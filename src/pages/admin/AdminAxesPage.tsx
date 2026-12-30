import { Compass, Eye, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type { KnowledgeAxisSummary } from "@/types/domain";

export function AdminAxesPage() {
  const { showToast } = useToast();

  const [axes, setAxes] = useState<KnowledgeAxisSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [passingGrade, setPassingGrade] = useState("7.0");
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadAxes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await rpcCall<KnowledgeAxisSummary[]>("admin_list_axes");
      setAxes(list);
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao carregar eixos de conhecimento."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAxes();
  }, [loadAxes]);

  const resetForm = () => {
    setEditingId(null);
    setCode("");
    setName("");
    setDescription("");
    setPassingGrade("7.0");
    setPublished(true);
  };

  const handleEdit = (axis: KnowledgeAxisSummary) => {
    setEditingId(axis.id);
    setCode(axis.code ?? "");
    setName(axis.name);
    setDescription(axis.description ?? "");
    setPassingGrade(String(axis.passingGrade));
    setPublished(axis.published);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      showToast({ type: "error", message: "Informe o nome do Eixo de Conhecimento." });
      return;
    }

    const parsedPassing = Number.parseFloat(passingGrade.replace(",", "."));
    if (!Number.isFinite(parsedPassing) || parsedPassing < 0 || parsedPassing > 10) {
      showToast({ type: "error", message: "A nota de corte deve estar entre 0 e 10." });
      return;
    }

    setSaving(true);
    try {
      await rpcCall("admin_upsert_axis", {
        p_id: editingId,
        p_code: code.trim() || null,
        p_name: name.trim(),
        p_description: description.trim() || null,
        p_passing_grade: parsedPassing,
        p_published: published,
      });
      showToast({
        type: "success",
        message: editingId
          ? "Eixo de Conhecimento atualizado."
          : "Eixo de Conhecimento cadastrado.",
      });
      resetForm();
      await loadAxes();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao salvar eixo."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublished = async (axis: KnowledgeAxisSummary) => {
    const nextPublished = !axis.published;
    setTogglingId(axis.id);
    try {
      await rpcCall("admin_upsert_axis", {
        p_id: axis.id,
        p_code: axis.code ?? null,
        p_name: axis.name,
        p_description: axis.description ?? null,
        p_passing_grade: axis.passingGrade,
        p_published: nextPublished,
      });
      if (editingId === axis.id) {
        setPublished(nextPublished);
      }
      showToast({
        type: "success",
        message: nextPublished
          ? "Eixo publicado para os estudantes."
          : "Eixo movido para rascunho.",
      });
      await loadAxes();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao alterar visibilidade do eixo."),
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (axis: KnowledgeAxisSummary) => {
    if (
      !window.confirm(
        `Excluir o eixo "${axis.name}" e todos os seus tópicos, questões e atividades?`,
      )
    ) {
      return;
    }

    try {
      await rpcCall("admin_delete_axis", { p_axis_id: axis.id });
      if (editingId === axis.id) {
        resetForm();
      }
      showToast({ type: "success", message: "Eixo removido." });
      await loadAxes();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao excluir eixo."),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Eixos de Conhecimento</h1>
        <p className="text-sm text-slate-600">
          Defina os eixos temáticos e seus tópicos. Eixos publicados ficam abertos para inscrição
          livre dos estudantes.
        </p>
      </div>

      {error ? <Banner variant="error" message={error} /> : null}

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <h2 className="text-base font-semibold text-slate-900">
          {editingId ? "Editar Eixo de Conhecimento" : "Novo Eixo de Conhecimento"}
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="axis-code" className="block text-xs font-medium text-slate-600">
              Código (opcional)
            </label>
            <input
              id="axis-code"
              type="text"
              placeholder="Ex.: LOG-01"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="axis-name" className="block text-xs font-medium text-slate-600">
              Nome do Eixo *
            </label>
            <input
              id="axis-name"
              type="text"
              placeholder="Ex.: Lógica de Programação"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="axis-passing-grade"
              className="block text-xs font-medium text-slate-600"
            >
              Nota de corte
            </label>
            <input
              id="axis-passing-grade"
              type="number"
              min={0}
              max={10}
              step="0.1"
              placeholder="7.0"
              value={passingGrade}
              onChange={(e) => setPassingGrade(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="axis-description" className="block text-xs font-medium text-slate-600">
              Descrição
            </label>
            <input
              id="axis-description"
              type="text"
              placeholder="Resumo do conteúdo abordado neste eixo"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label
            htmlFor="axis-published"
            className="inline-flex items-center gap-2 text-sm text-slate-700"
          >
            <input
              id="axis-published"
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="rounded border-slate-300"
            />
            Publicado (visível para inscrição livre)
          </label>

          <div className="flex gap-2">
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar edição
              </button>
            ) : null}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {saving ? "Salvando..." : editingId ? "Salvar alterações" : "Cadastrar eixo"}
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <LoadingState message="Carregando eixos..." />
      ) : axes.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="Nenhum eixo cadastrado"
          description="Crie um Eixo de Conhecimento acima para organizar tópicos, questões e atividades."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {axes.map((axis) => (
            <article
              key={axis.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {axis.code ? (
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                          {axis.code}
                        </span>
                      ) : null}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                          axis.published
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {axis.published ? (
                          <Eye className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                        )}
                        {axis.published ? "Publicado" : "Rascunho"}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-bold text-slate-900">{axis.name}</h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={togglingId === axis.id}
                      onClick={() => void handleTogglePublished(axis)}
                      aria-label={axis.published ? "Ocultar eixo" : "Publicar eixo"}
                      title={axis.published ? "Mover para rascunho" : "Publicar eixo"}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        axis.published
                          ? "text-slate-600 hover:bg-slate-100"
                          : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      {axis.published ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          Ocultar
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Publicar
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(axis)}
                      aria-label="Editar eixo"
                      title="Editar eixo"
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(axis)}
                      aria-label="Excluir eixo"
                      title="Excluir eixo"
                      className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {axis.description ? (
                  <p className="mt-2 line-clamp-2 text-sm text-slate-600">{axis.description}</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>{axis.topicCount ?? 0} tópico(s)</span>
                  <span>{axis.questionCount ?? 0} questão(ões)</span>
                  <span>{axis.activityCount ?? 0} atividade(s)</span>
                  <span>{axis.enrolledCount ?? 0} inscrito(s)</span>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3">
                <Link
                  to={`/admin/eixos/${axis.id}`}
                  className="inline-flex w-full items-center justify-center rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-200"
                >
                  Gerenciar Tópicos e Inscritos
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

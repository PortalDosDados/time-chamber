import { ArrowLeft, Layers, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type { AdminAxisDetailResponse, TopicDto } from "@/types/domain";

function collectDescendantTopicIds(topics: TopicDto[], rootId: string): Set<string> {
  const excluded = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const topic of topics) {
      if (topic.parentTopicId === current && !excluded.has(topic.id)) {
        excluded.add(topic.id);
        queue.push(topic.id);
      }
    }
  }
  return excluded;
}

export function AdminAxisDetailPage() {
  const { axisId } = useParams<{ axisId: string }>();
  const { showToast } = useToast();

  const [detail, setDetail] = useState<AdminAxisDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [topicParentId, setTopicParentId] = useState("");
  const [topicCode, setTopicCode] = useState("");
  const [topicName, setTopicName] = useState("");
  const [topicOrderIndex, setTopicOrderIndex] = useState("");
  const [savingTopic, setSavingTopic] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!axisId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await rpcCall<AdminAxisDetailResponse>("admin_get_axis_detail", {
        p_axis_id: axisId,
      });
      setDetail(res);
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao carregar eixo de conhecimento."));
    } finally {
      setLoading(false);
    }
  }, [axisId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const resetTopicForm = () => {
    setEditingTopicId(null);
    setTopicParentId("");
    setTopicCode("");
    setTopicName("");
    setTopicOrderIndex("");
  };

  const handleEditTopic = (topic: TopicDto) => {
    setEditingTopicId(topic.id);
    setTopicParentId(topic.parentTopicId ?? "");
    setTopicCode(topic.code ?? "");
    setTopicName(topic.name);
    setTopicOrderIndex(String(topic.orderIndex));
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const availableParentTopics = useMemo(() => {
    const topics = detail?.topics ?? [];
    if (!editingTopicId) return topics;
    const excluded = collectDescendantTopicIds(topics, editingTopicId);
    return topics.filter((t) => !excluded.has(t.id));
  }, [detail?.topics, editingTopicId]);

  const handleSubmitTopic = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!axisId || !topicName.trim()) {
      showToast({ type: "error", message: "Informe o nome do tópico." });
      return;
    }

    const parsedOrder = Number.parseInt(topicOrderIndex, 10);
    const resolvedOrderIndex = Number.isFinite(parsedOrder)
      ? parsedOrder
      : (detail?.topics.length ?? 0) + 1;

    setSavingTopic(true);
    try {
      await rpcCall("admin_upsert_topic", {
        p_id: editingTopicId,
        p_axis_id: axisId,
        p_parent_topic_id: topicParentId || null,
        p_code: topicCode.trim() || null,
        p_name: topicName.trim(),
        p_order_index: resolvedOrderIndex,
      });
      const wasEditing = Boolean(editingTopicId);
      resetTopicForm();
      showToast({
        type: "success",
        message: wasEditing ? "Tópico atualizado." : "Tópico adicionado.",
      });
      await loadDetail();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao salvar tópico."),
      });
    } finally {
      setSavingTopic(false);
    }
  };

  const handleDeleteTopic = async (topic: TopicDto) => {
    if (!window.confirm(`Remover o tópico "${topic.name}"?`)) return;
    try {
      await rpcCall("admin_delete_topic", { p_topic_id: topic.id });
      if (editingTopicId) {
        const excluded = collectDescendantTopicIds(detail?.topics ?? [], topic.id);
        if (excluded.has(editingTopicId)) {
          resetTopicForm();
        }
      }
      showToast({ type: "success", message: "Tópico removido." });
      await loadDetail();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao remover tópico."),
      });
    }
  };

  if (loading) return <LoadingState message="Carregando detalhes do eixo..." />;
  if (error || !detail) {
    return <Banner variant="error" message={error ?? "Eixo de Conhecimento não encontrado."} />;
  }

  const renderTopicTree = (parentId: string | null = null, depth = 0) => {
    const items = detail.topics.filter((t) => t.parentTopicId === parentId);
    return items.map((topic) => (
      <div key={topic.id} className={depth > 0 ? "ml-5 border-l border-slate-200 pl-3" : ""}>
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <span>
            {topic.code ? (
              <span className="mr-1.5 font-mono text-xs font-semibold text-amber-700">
                {topic.code}
              </span>
            ) : null}
            {topic.name}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleEditTopic(topic)}
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              aria-label="Editar tópico"
              title="Editar tópico"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteTopic(topic)}
              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
              aria-label="Excluir tópico"
              title="Excluir tópico"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
        {renderTopicTree(topic.id, depth + 1)}
      </div>
    ));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to="/admin/eixos"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Eixos
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{detail.axis.name}</h1>
          <p className="text-xs text-slate-500">
            {detail.axis.code ? `Código ${detail.axis.code} · ` : ""}
            Corte {detail.axis.passingGrade.toFixed(1)} · {detail.topics.length} tópico(s) ·{" "}
            {detail.students.length} estudante(s) inscrito(s)
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-amber-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Árvore Hierárquica de Tópicos
            </h2>
          </div>

          <form ref={formRef} onSubmit={handleSubmitTopic} className="mt-4 space-y-2">
            {editingTopicId ? (
              <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                <span>Editando tópico selecionado</span>
                <button
                  type="button"
                  onClick={resetTopicForm}
                  className="font-semibold text-amber-800 hover:underline"
                >
                  Cancelar edição
                </button>
              </div>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-12">
              <select
                aria-label="Tópico pai"
                value={topicParentId}
                onChange={(e) => setTopicParentId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-4"
              >
                <option value="">Tópico raiz (sem pai)</option>
                {availableParentTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code ? `${t.code} - ` : ""}
                    {t.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Código do tópico"
                placeholder="Cód. (1.1)"
                value={topicCode}
                onChange={(e) => setTopicCode(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />
              <input
                type="text"
                aria-label="Nome do tópico"
                placeholder="Nome do tópico"
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-3"
              />
              <input
                type="number"
                min={0}
                aria-label="Ordem do tópico"
                placeholder="Ordem"
                value={topicOrderIndex}
                onChange={(e) => setTopicOrderIndex(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-1"
              />
              <button
                type="submit"
                disabled={savingTopic}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 sm:col-span-2"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {editingTopicId ? "Salvar" : "Incluir"}
              </button>
            </div>
          </form>

          <div className="mt-4">
            {detail.topics.length === 0 ? (
              <p className="text-sm text-slate-500">Nenhum tópico cadastrado ainda.</p>
            ) : (
              renderTopicTree(null, 0)
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-amber-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Estudantes Inscritos ({detail.students.length})
            </h2>
          </div>

          {detail.students.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              Nenhum estudante se inscreveu neste eixo até o momento.
            </p>
          ) : (
            <div className="mt-4 space-y-2">
              {detail.students.map((student) => (
                <div
                  key={student.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{student.displayName}</p>
                    <p className="font-mono text-xs text-slate-500">@{student.username}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      student.active
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {student.active ? "Ativo" : "Inativo"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

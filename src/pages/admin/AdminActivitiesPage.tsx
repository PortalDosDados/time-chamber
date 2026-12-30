import {
  ArrowDown,
  ArrowUp,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { shuffleArray } from "@/lib/shuffle";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type {
  ActivityMode,
  AdminActivityDto,
  AdminAxisDetailResponse,
  AdminQuestionDto,
  FeedbackPolicy,
  GradePolicy,
  KnowledgeAxisSummary,
  QuestionType,
  TopicDto,
} from "@/types/domain";

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function formatDateTimeRange(startsAt: string | null, endsAt: string | null): string | null {
  if (!startsAt && !endsAt) return null;
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  if (startsAt && endsAt) {
    return `Janela: ${fmt(startsAt)} até ${fmt(endsAt)}`;
  }
  if (startsAt) {
    return `Início: ${fmt(startsAt)}`;
  }
  return `Prazo: ${fmt(endsAt!)}`;
}

export function AdminActivitiesPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const initialParamsRef = useRef({
    axisId: searchParams.get("axisId") ?? "",
    topicId: searchParams.get("topicId") ?? "",
    mode: searchParams.get("mode") ?? "",
  });

  const [axes, setAxes] = useState<KnowledgeAxisSummary[]>([]);
  const [selectedAxisId, setSelectedAxisId] = useState("");
  const [activities, setActivities] = useState<AdminActivityDto[]>([]);
  const [questions, setQuestions] = useState<AdminQuestionDto[]>([]);
  const [topics, setTopics] = useState<TopicDto[]>([]);
  const [qSearch, setQSearch] = useState("");
  const [qTopicFilter, setQTopicFilter] = useState("");
  const [qTypeFilter, setQTypeFilter] = useState<"ALL" | QuestionType>("ALL");
  const [drawCount, setDrawCount] = useState("5");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<ActivityMode>("PRACTICE");
  const [maxAttempts, setMaxAttempts] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [gradePolicy, setGradePolicy] = useState<GradePolicy>("HIGHEST");
  const [feedbackPolicy, setFeedbackPolicy] = useState<FeedbackPolicy>("IMMEDIATE");
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [published, setPublished] = useState(true);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actSearch, setActSearch] = useState("");
  const [actStatusFilter, setActStatusFilter] = useState<"ALL" | "PUBLISHED" | "DRAFT">("ALL");
  const [actModeFilter, setActModeFilter] = useState<"ALL" | ActivityMode>("ALL");

  useEffect(() => {
    const {
      axisId: paramAxisId,
      topicId: paramTopicId,
      mode: paramMode,
    } = initialParamsRef.current;
    if (paramMode === "PRACTICE" || paramMode === "GRADED") {
      setMode(paramMode);
      setFeedbackPolicy(paramMode === "GRADED" ? "AFTER_SUBMIT" : "IMMEDIATE");
    }
    if (paramTopicId) {
      setQTopicFilter(paramTopicId);
    }

    rpcCall<KnowledgeAxisSummary[]>("admin_list_axes")
      .then((list) => {
        setAxes(list);
        const preferredAxis = paramAxisId ? list.find((a) => a.id === paramAxisId) : undefined;
        if (preferredAxis) {
          setSelectedAxisId(preferredAxis.id);
        } else if (list[0]) {
          setSelectedAxisId(list[0].id);
        }
      })
      .catch((err) => setError(formatRpcErrorMessage(err, "Erro ao carregar eixos.")))
      .finally(() => setLoading(false));
  }, []);

  const loadAxisData = useCallback(async (axisId: string) => {
    setLoading(true);
    setError(null);
    try {
      const [acts, qs, detail] = await Promise.all([
        rpcCall<AdminActivityDto[]>("admin_list_activities", { p_axis_id: axisId }),
        rpcCall<AdminQuestionDto[]>("admin_list_questions", { p_axis_id: axisId }),
        rpcCall<AdminAxisDetailResponse>("admin_get_axis_detail", { p_axis_id: axisId }).catch(
          () => null,
        ),
      ]);
      const loadedTopics = detail?.topics ?? [];
      setActivities(acts);
      setQuestions(qs);
      setTopics(loadedTopics);
      if (detail !== null) {
        setQTopicFilter((prev) => {
          if (!prev || prev === "__NONE__") return prev;
          return loadedTopics.some((t) => t.id === prev) ? prev : "";
        });
      }
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao carregar atividades."));
    } finally {
      setLoading(false);
    }
  }, []);

  const topicMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const topic of topics) {
      map.set(topic.id, topic.code ? `${topic.code} — ${topic.name}` : topic.name);
    }
    return map;
  }, [topics]);

  const filteredQuestions = useMemo(() => {
    const query = qSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (qTypeFilter !== "ALL" && q.type !== qTypeFilter) return false;
      if (qTopicFilter === "__NONE__" && q.topicIds.length > 0) return false;
      if (qTopicFilter && qTopicFilter !== "__NONE__" && !q.topicIds.includes(qTopicFilter)) {
        return false;
      }
      if (query && !q.promptMarkdown.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [questions, qSearch, qTopicFilter, qTypeFilter]);

  const handleDrawQuestions = () => {
    const count = Math.max(1, Number.parseInt(drawCount, 10) || 5);
    const available = filteredQuestions.filter((q) => !selectedQuestionIds.includes(q.id));
    if (available.length === 0) {
      showToast({
        type: "info",
        message: "Todas as questões deste filtro já estão selecionadas.",
      });
      return;
    }
    const picked = shuffleArray(available)
      .slice(0, count)
      .map((q) => q.id);
    setSelectedQuestionIds((prev) => [...prev, ...picked]);
    showToast({
      type: "success",
      message: `${picked.length} questão(ões) sorteada(s) e adicionada(s).`,
    });
  };

  const moveQuestion = (fromIdx: number, toIdx: number) => {
    setSelectedQuestionIds((prev) => {
      if (toIdx < 0 || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const questionById = useMemo(() => {
    const map = new Map<string, AdminQuestionDto>();
    questions.forEach((q) => map.set(q.id, q));
    return map;
  }, [questions]);

  useEffect(() => {
    if (selectedAxisId) {
      void loadAxisData(selectedAxisId);
    } else {
      setActivities([]);
      setQuestions([]);
    }
  }, [selectedAxisId, loadAxisData]);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setMode("PRACTICE");
    setMaxAttempts("");
    setStartsAt("");
    setEndsAt("");
    setGradePolicy("HIGHEST");
    setFeedbackPolicy("IMMEDIATE");
    setShuffleQuestions(true);
    setShuffleOptions(true);
    setPublished(true);
    setSelectedQuestionIds([]);
  }, []);

  const handleAxisChange = (nextAxisId: string) => {
    setSelectedAxisId(nextAxisId);
    resetForm();
    setQTopicFilter("");
    setQSearch("");
    setQTypeFilter("ALL");
  };

  const handleEdit = (act: AdminActivityDto) => {
    setEditingId(act.id);
    setTitle(act.title);
    setDescription(act.description ?? "");
    setMode(act.mode);
    setMaxAttempts(act.maxAttempts !== null ? String(act.maxAttempts) : "");
    setStartsAt(toLocalDatetimeInput(act.startsAt));
    setEndsAt(toLocalDatetimeInput(act.endsAt));
    setGradePolicy(act.gradePolicy);
    setFeedbackPolicy(act.feedbackPolicy);
    setShuffleQuestions(act.shuffleQuestions);
    setShuffleOptions(act.shuffleOptions);
    setPublished(act.published);
    setSelectedQuestionIds(act.questionIds);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDuplicate = (act: AdminActivityDto) => {
    setEditingId(null);
    setTitle(`${act.title} (cópia)`);
    setDescription(act.description ?? "");
    setMode(act.mode);
    setMaxAttempts(act.maxAttempts !== null ? String(act.maxAttempts) : "");
    setStartsAt(toLocalDatetimeInput(act.startsAt));
    setEndsAt(toLocalDatetimeInput(act.endsAt));
    setGradePolicy(act.gradePolicy);
    setFeedbackPolicy(act.feedbackPolicy);
    setShuffleQuestions(act.shuffleQuestions);
    setShuffleOptions(act.shuffleOptions);
    setPublished(false);
    setSelectedQuestionIds([...act.questionIds]);
    showToast({
      type: "info",
      message: "Atividade duplicada como rascunho. Ajuste os dados e clique em Criar atividade.",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleTogglePublished = async (act: AdminActivityDto) => {
    if (!selectedAxisId) return;
    const nextPublished = !act.published;
    setTogglingId(act.id);
    try {
      await rpcCall("admin_upsert_activity", {
        p_payload: {
          id: act.id,
          axisId: act.axisId,
          title: act.title,
          description: act.description,
          mode: act.mode,
          maxAttempts: act.maxAttempts,
          startsAt: act.startsAt,
          endsAt: act.endsAt,
          gradePolicy: act.gradePolicy,
          feedbackPolicy: act.feedbackPolicy,
          shuffleQuestions: act.shuffleQuestions,
          shuffleOptions: act.shuffleOptions,
          published: nextPublished,
          questionIds: act.questionIds,
        },
      });
      showToast({
        type: "success",
        message: nextPublished
          ? "Atividade publicada para os estudantes."
          : "Atividade movida para rascunho.",
      });
      await loadAxisData(selectedAxisId);
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao alterar status da atividade."),
      });
    } finally {
      setTogglingId(null);
    }
  };

  const filteredActivities = useMemo(() => {
    const query = actSearch.trim().toLowerCase();
    return activities.filter((act) => {
      if (actStatusFilter === "PUBLISHED" && !act.published) return false;
      if (actStatusFilter === "DRAFT" && act.published) return false;
      if (actModeFilter !== "ALL" && act.mode !== actModeFilter) return false;
      if (query) {
        const haystacks = [act.title, act.description ?? ""];
        if (!haystacks.some((h) => h.toLowerCase().includes(query))) return false;
      }
      return true;
    });
  }, [activities, actSearch, actStatusFilter, actModeFilter]);

  const hasActivityFilters = Boolean(
    actSearch.trim() || actStatusFilter !== "ALL" || actModeFilter !== "ALL",
  );

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedAxisId || !title.trim()) {
      showToast({ type: "error", message: "Informe o eixo e o título da atividade." });
      return;
    }

    if (mode === "GRADED" && feedbackPolicy === "IMMEDIATE") {
      showToast({
        type: "error",
        message: "Atividades avaliativas não podem usar feedback imediato.",
      });
      return;
    }

    if (startsAt && endsAt && new Date(startsAt).getTime() >= new Date(endsAt).getTime()) {
      showToast({
        type: "error",
        message: "A data de início deve ser anterior à data de término.",
      });
      return;
    }

    let parsedMaxAttempts: number | null = null;
    if (maxAttempts.trim() !== "") {
      const parsed = Number(maxAttempts.trim());
      if (!Number.isInteger(parsed) || parsed < 1) {
        showToast({
          type: "error",
          message: "O máximo de tentativas deve ser um número inteiro maior ou igual a 1.",
        });
        return;
      }
      parsedMaxAttempts = parsed;
    }

    if (published && selectedQuestionIds.length === 0) {
      showToast({
        type: "error",
        message: "Selecione pelo menos 1 questão antes de publicar a atividade.",
      });
      return;
    }

    setSaving(true);
    try {
      await rpcCall("admin_upsert_activity", {
        p_payload: {
          id: editingId,
          axisId: selectedAxisId,
          title: title.trim(),
          description: description.trim() || null,
          mode,
          maxAttempts: parsedMaxAttempts,
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
          gradePolicy,
          feedbackPolicy,
          shuffleQuestions,
          shuffleOptions,
          published,
          questionIds: selectedQuestionIds,
        },
      });
      showToast({
        type: "success",
        message: editingId ? "Atividade atualizada." : "Atividade criada.",
      });
      resetForm();
      await loadAxisData(selectedAxisId);
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao salvar atividade."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (activityId: string) => {
    if (!selectedAxisId || !window.confirm("Excluir esta atividade e suas tentativas?")) return;
    try {
      await rpcCall("admin_delete_activity", { p_activity_id: activityId });
      if (editingId === activityId) {
        resetForm();
      }
      await loadAxisData(selectedAxisId);
      showToast({ type: "success", message: "Atividade removida." });
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao excluir atividade."),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Atividades (Treino e Avaliativas)</h1>
        <p className="text-sm text-slate-600">
          Notas na escala 0 a 10 com peso igual. Atividades avaliativas compõem a média aritmética
          do Eixo de Conhecimento.
        </p>
      </div>

      <div>
        <label htmlFor="activity-axis-select" className="block text-xs font-medium text-slate-600">
          Eixo de Conhecimento
        </label>
        <select
          id="activity-axis-select"
          value={selectedAxisId}
          onChange={(e) => handleAxisChange(e.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm sm:max-w-md"
        >
          <option value="">Selecione o eixo...</option>
          {axes.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code ? `${a.code} — ` : ""}
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {error ? <Banner variant="error" message={error} /> : null}

      {selectedAxisId ? (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h2 className="text-base font-semibold text-slate-900">
            {editingId ? "Editar atividade" : "Nova atividade"}
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600">Título *</label>
              <input
                type="text"
                placeholder="Ex.: Avaliação 01 — Estruturas de Controle"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="activity-mode-select"
                className="block text-xs font-medium text-slate-600"
              >
                Modo
              </label>
              <select
                id="activity-mode-select"
                value={mode}
                onChange={(e) => {
                  const next = e.target.value as ActivityMode;
                  setMode(next);
                  if (next === "GRADED" && feedbackPolicy === "IMMEDIATE") {
                    setFeedbackPolicy("AFTER_SUBMIT");
                  }
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PRACTICE">Treino (sem média)</option>
                <option value="GRADED">Avaliativa (com média)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Política de nota</label>
              <select
                value={gradePolicy}
                onChange={(e) => setGradePolicy(e.target.value as GradePolicy)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="HIGHEST">Maior nota (HIGHEST)</option>
                <option value="LATEST">Última tentativa (LATEST)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="activity-feedback-select"
                className="block text-xs font-medium text-slate-600"
              >
                Política de feedback
              </label>
              <select
                id="activity-feedback-select"
                value={feedbackPolicy}
                onChange={(e) => {
                  const next = e.target.value as FeedbackPolicy;
                  if (mode === "GRADED" && next === "IMMEDIATE") {
                    showToast({
                      type: "warning",
                      message: "Atividades avaliativas não permitem feedback imediato.",
                    });
                    setFeedbackPolicy("AFTER_SUBMIT");
                    return;
                  }
                  setFeedbackPolicy(next);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="IMMEDIATE" disabled={mode === "GRADED"}>
                  Imediato (apenas Treino)
                </option>
                <option value="AFTER_SUBMIT">Após finalizar tentativa</option>
                <option value="AFTER_DEADLINE">Após prazo final</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Máx. tentativas (vazio = ilimitado)
              </label>
              <input
                type="number"
                min={1}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Início (opcional)</label>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Término (opcional)</label>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Descrição</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-sm text-slate-700">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              Embaralhar questões
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              Embaralhar alternativas
            </label>
            <label className="inline-flex items-center gap-2 font-semibold text-emerald-700">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
              />
              Publicada para os estudantes
            </label>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-600">
                Questões da atividade ({selectedQuestionIds.length} selecionada(s))
              </p>
              {questions.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    aria-label="Quantidade para sorteio"
                    value={drawCount}
                    onChange={(e) => setDrawCount(e.target.value)}
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleDrawQuestions}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-200"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                    Sortear questões
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedQuestionIds((prev) =>
                        Array.from(new Set([...prev, ...filteredQuestions.map((q) => q.id)])),
                      )
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Selecionar filtradas ({filteredQuestions.length})
                  </button>
                  {selectedQuestionIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setSelectedQuestionIds([])}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Limpar seleção
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            {questions.length === 0 ? (
              <p className="mt-1 text-xs text-amber-700">
                Cadastre questões neste eixo antes de vincular à atividade.
              </p>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={qSearch}
                    onChange={(e) => setQSearch(e.target.value)}
                    placeholder="Filtrar questões por enunciado..."
                    className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <select
                    aria-label="Filtrar seletor por tópico"
                    value={qTopicFilter}
                    onChange={(e) => setQTopicFilter(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="">Todos os tópicos</option>
                    <option value="__NONE__">Sem tópico vinculado</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.code ? `${t.code} — ` : ""}
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filtrar seletor por tipo"
                    value={qTypeFilter}
                    onChange={(e) => setQTypeFilter(e.target.value as "ALL" | QuestionType)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="ALL">Todos os tipos</option>
                    <option value="MULTIPLE_CHOICE">Múltipla Escolha</option>
                    <option value="TRUE_FALSE">Verdadeiro/Falso</option>
                  </select>
                </div>

                <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3">
                  {filteredQuestions.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Nenhuma questão encontrada para o filtro atual.
                    </p>
                  ) : (
                    filteredQuestions.map((q) => {
                      const checked = selectedQuestionIds.includes(q.id);
                      return (
                        <label
                          key={q.id}
                          className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 text-sm hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedQuestionIds((prev) => [...prev, q.id]);
                              } else {
                                setSelectedQuestionIds((prev) => prev.filter((id) => id !== q.id));
                              }
                            }}
                            className="mt-1"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="line-clamp-2 text-slate-800">{q.promptMarkdown}</span>
                            {q.topicIds.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {q.topicIds.map((topicId) => (
                                  <span
                                    key={topicId}
                                    className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800"
                                  >
                                    {topicMap.get(topicId) ?? "Tópico"}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>

                {selectedQuestionIds.length > 0 ? (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-amber-950">
                        Ordem das questões selecionadas ({selectedQuestionIds.length})
                      </p>
                      {shuffleQuestions ? (
                        <span className="text-[11px] text-amber-800">
                          Como &quot;Embaralhar questões&quot; está ativo, esta ordem será
                          embaralhada a cada tentativa.
                        </span>
                      ) : null}
                    </div>
                    <ol className="max-h-48 space-y-1.5 overflow-y-auto">
                      {selectedQuestionIds.map((qId, idx) => {
                        const q = questionById.get(qId);
                        if (!q) return null;
                        return (
                          <li
                            key={qId}
                            className="flex items-center gap-2 rounded-lg border border-amber-200/80 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <span className="w-6 shrink-0 font-mono font-bold text-amber-700">
                              #{idx + 1}
                            </span>
                            <span className="line-clamp-1 min-w-0 flex-1 text-slate-800">
                              {q.promptMarkdown}
                            </span>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveQuestion(idx, idx - 1)}
                                aria-label={`Mover questão ${idx + 1} para cima`}
                                title="Mover para cima"
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === selectedQuestionIds.length - 1}
                                onClick={() => moveQuestion(idx, idx + 1)}
                                aria-label={`Mover questão ${idx + 1} para baixo`}
                                title="Mover para baixo"
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedQuestionIds((prev) => prev.filter((id) => id !== qId))
                                }
                                aria-label={`Remover questão ${idx + 1}`}
                                title="Remover da atividade"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ) : null}
              </>
            )}
          </div>

          <div className="flex justify-end gap-2">
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancelar
              </button>
            ) : null}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {saving ? "Salvando..." : editingId ? "Atualizar atividade" : "Criar atividade"}
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <LoadingState message="Carregando atividades..." />
      ) : !selectedAxisId ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Selecione um Eixo de Conhecimento"
          description="Escolha um eixo acima para gerenciar suas atividades."
        />
      ) : activities.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Nenhuma atividade neste eixo"
          description="Crie uma atividade de Treino ou Avaliativa selecionando questões do banco."
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="relative sm:col-span-2">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={actSearch}
                  onChange={(e) => setActSearch(e.target.value)}
                  placeholder="Buscar atividade por título ou descrição..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm"
                />
              </div>
              <select
                aria-label="Filtrar atividades por status"
                value={actStatusFilter}
                onChange={(e) =>
                  setActStatusFilter(e.target.value as "ALL" | "PUBLISHED" | "DRAFT")
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">Todos os status</option>
                <option value="PUBLISHED">Publicadas</option>
                <option value="DRAFT">Rascunhos</option>
              </select>
              <select
                aria-label="Filtrar atividades por modo"
                value={actModeFilter}
                onChange={(e) => setActModeFilter(e.target.value as "ALL" | ActivityMode)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">Todos os modos</option>
                <option value="PRACTICE">Treino</option>
                <option value="GRADED">Avaliativa</option>
              </select>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Exibindo {filteredActivities.length} de {activities.length} atividade(s)
              </span>
              {hasActivityFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setActSearch("");
                    setActStatusFilter("ALL");
                    setActModeFilter("ALL");
                  }}
                  className="font-semibold text-amber-700 hover:underline"
                >
                  Limpar filtros
                </button>
              ) : null}
            </div>
          </div>

          {filteredActivities.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title="Nenhuma atividade corresponde aos filtros"
              description="Ajuste a busca, status ou modo selecionado para visualizar atividades."
            />
          ) : (
            <div className="space-y-3">
              {filteredActivities.map((act) => (
                <article
                  key={act.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          act.mode === "GRADED"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {act.mode === "GRADED" ? "Avaliativa" : "Treino"}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          act.published
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {act.published ? "Publicada" : "Rascunho"}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-slate-900">{act.title}</h3>
                    <p className="text-xs text-slate-500">
                      {act.questionIds.length} questão(ões) · {act.attemptCount} tentativa(s) ·{" "}
                      {act.maxAttempts !== null
                        ? `${act.maxAttempts} tentativa(s) máx.`
                        : "Tentativas ilimitadas"}{" "}
                      · Política {act.gradePolicy} / {act.feedbackPolicy}
                    </p>
                    {formatDateTimeRange(act.startsAt, act.endsAt) ? (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatDateTimeRange(act.startsAt, act.endsAt)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={togglingId === act.id}
                      onClick={() => void handleTogglePublished(act)}
                      aria-label={act.published ? "Despublicar atividade" : "Publicar atividade"}
                      title={act.published ? "Mover para rascunho" : "Publicar atividade"}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        act.published
                          ? "text-slate-600 hover:bg-slate-100"
                          : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      {act.published ? (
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
                      onClick={() => handleDuplicate(act)}
                      aria-label="Duplicar atividade"
                      title="Duplicar atividade"
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-amber-700"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(act)}
                      aria-label="Editar atividade"
                      title="Editar atividade"
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(act.id)}
                      aria-label="Excluir atividade"
                      title="Excluir atividade"
                      className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

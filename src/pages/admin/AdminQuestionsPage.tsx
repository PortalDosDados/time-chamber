import {
  Copy,
  Download,
  FileUp,
  HelpCircle,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { MarkdownContent } from "@/components/MarkdownContent";
import { useToast } from "@/contexts/ToastContext";
import {
  serializeQuestionsCsv,
  serializeQuestionsJson,
  triggerTextDownload,
} from "@/lib/exporters/questions";
import {
  parseQuestionsCsv,
  parseQuestionsJson,
  type QuestionImportIssue,
} from "@/lib/importers/questions";
import { formatRpcErrorMessage, rpcCall, uploadQuestionImage } from "@/lib/supabase";
import type {
  AdminAxisDetailResponse,
  AdminQuestionDto,
  KnowledgeAxisSummary,
  QuestionType,
} from "@/types/domain";

interface DraftOption {
  text: string;
  isCorrect: boolean;
}

const DEFAULT_MC_OPTIONS: DraftOption[] = [
  { text: "", isCorrect: true },
  { text: "", isCorrect: false },
  { text: "", isCorrect: false },
  { text: "", isCorrect: false },
];

export function AdminQuestionsPage() {
  const { showToast } = useToast();

  const [axes, setAxes] = useState<KnowledgeAxisSummary[]>([]);
  const [selectedAxisId, setSelectedAxisId] = useState("");
  const [axisDetail, setAxisDetail] = useState<AdminAxisDetailResponse | null>(null);
  const [questions, setQuestions] = useState<AdminQuestionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [qType, setQType] = useState<QuestionType>("MULTIPLE_CHOICE");
  const [promptMarkdown, setPromptMarkdown] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [explanationMarkdown, setExplanationMarkdown] = useState("");
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [options, setOptions] = useState<DraftOption[]>(DEFAULT_MC_OPTIONS);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState("");
  const [batchFormat, setBatchFormat] = useState<"json" | "csv">("json");
  const [batchIssues, setBatchIssues] = useState<QuestionImportIssue[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterTopicId, setFilterTopicId] = useState("");
  const [filterType, setFilterType] = useState<"ALL" | QuestionType>("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setIsDuplicating(false);
    setQType("MULTIPLE_CHOICE");
    setPromptMarkdown("");
    setImageUrl("");
    setExplanationMarkdown("");
    setSelectedTopicIds([]);
    setOptions(DEFAULT_MC_OPTIONS.map((o) => ({ ...o })));
  }, []);

  useEffect(() => {
    rpcCall<KnowledgeAxisSummary[]>("admin_list_axes")
      .then((list) => {
        setAxes(list);
        if (list[0]) setSelectedAxisId(list[0].id);
      })
      .catch((err) => setError(formatRpcErrorMessage(err, "Erro ao carregar eixos.")))
      .finally(() => setLoading(false));
  }, []);

  const loadAxisQuestions = useCallback(async (axisId: string) => {
    setLoading(true);
    setError(null);
    try {
      const [detail, list] = await Promise.all([
        rpcCall<AdminAxisDetailResponse>("admin_get_axis_detail", { p_axis_id: axisId }),
        rpcCall<AdminQuestionDto[]>("admin_list_questions", { p_axis_id: axisId }),
      ]);
      setAxisDetail(detail);
      setQuestions(list);
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao carregar questões."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    resetForm();
    setSelectedIds([]);
    setBatchIssues([]);
    if (selectedAxisId) {
      void loadAxisQuestions(selectedAxisId);
    } else {
      setQuestions([]);
      setAxisDetail(null);
    }
  }, [selectedAxisId, loadAxisQuestions, resetForm]);

  const handleTypeChange = (nextType: QuestionType) => {
    setQType(nextType);
    if (nextType === "TRUE_FALSE") {
      setOptions([
        { text: "Verdadeiro", isCorrect: true },
        { text: "Falso", isCorrect: false },
      ]);
    } else if (options.length < 3) {
      setOptions(DEFAULT_MC_OPTIONS.map((o) => ({ ...o })));
    }
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const publicUrl = await uploadQuestionImage(file);
      setImageUrl(publicUrl);
      showToast({ type: "success", message: "Imagem enviada para o Supabase Storage." });
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro no upload da imagem."),
      });
    } finally {
      input.value = "";
      setUploadingImg(false);
    }
  };

  const handleRemoveOption = (idx: number) => {
    setOptions((prev) => {
      if (prev.length <= 2) return prev;
      const removedWasCorrect = prev[idx]?.isCorrect ?? false;
      const next = prev.filter((_, i) => i !== idx);
      if (removedWasCorrect && next.length > 0 && !next.some((o) => o.isCorrect)) {
        next[0] = { ...next[0]!, isCorrect: true };
      }
      return next;
    });
  };

  const handleSaveQuestion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedAxisId || !promptMarkdown.trim()) {
      showToast({ type: "error", message: "Selecione o eixo e preencha o enunciado." });
      return;
    }

    const cleanOptions = options.filter((o) => o.text.trim().length > 0);
    if (cleanOptions.length < 2 || cleanOptions.filter((o) => o.isCorrect).length !== 1) {
      showToast({
        type: "error",
        message: "Informe pelo menos 2 alternativas e marque exatamente 1 correta.",
      });
      return;
    }

    setSaving(true);
    try {
      await rpcCall("admin_upsert_question", {
        p_payload: {
          id: editingId,
          axisId: selectedAxisId,
          type: qType,
          promptMarkdown: promptMarkdown.trim(),
          imageUrl: imageUrl.trim() || null,
          explanationMarkdown: explanationMarkdown.trim() || null,
          topicIds: selectedTopicIds,
          options: cleanOptions.map((o, idx) => ({
            text: o.text.trim(),
            isCorrect: o.isCorrect,
            orderIndex: idx + 1,
          })),
        },
      });
      showToast({
        type: "success",
        message: editingId ? "Questão atualizada." : "Questão cadastrada.",
      });
      resetForm();
      await loadAxisQuestions(selectedAxisId);
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao salvar questão."),
      });
    } finally {
      setSaving(false);
    }
  };

  const topicMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const topic of axisDetail?.topics ?? []) {
      map.set(topic.id, topic.code ? `${topic.code} — ${topic.name}` : topic.name);
    }
    return map;
  }, [axisDetail]);

  const topicCodeById = useMemo(() => {
    const map = new Map<string, string>();
    for (const topic of axisDetail?.topics ?? []) {
      if (topic.code) map.set(topic.id, topic.code);
    }
    return map;
  }, [axisDetail]);

  const filteredQuestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (filterType !== "ALL" && q.type !== filterType) {
        return false;
      }
      if (filterTopicId === "__NONE__") {
        if (q.topicIds.length > 0) return false;
      } else if (filterTopicId) {
        if (!q.topicIds.includes(filterTopicId)) return false;
      }
      if (query) {
        const haystacks = [
          q.promptMarkdown,
          q.explanationMarkdown ?? "",
          ...q.options.map((o) => o.text),
        ];
        if (!haystacks.some((h) => h.toLowerCase().includes(query))) {
          return false;
        }
      }
      return true;
    });
  }, [questions, filterType, filterTopicId, searchQuery]);

  const hasActiveFilters = Boolean(searchQuery.trim() || filterTopicId || filterType !== "ALL");

  const handleEditQuestion = (q: AdminQuestionDto) => {
    setIsDuplicating(false);
    setEditingId(q.id);
    setQType(q.type);
    setPromptMarkdown(q.promptMarkdown);
    setImageUrl(q.imageUrl ?? "");
    setExplanationMarkdown(q.explanationMarkdown ?? "");
    setSelectedTopicIds([...q.topicIds]);
    setOptions(q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })));
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleDuplicateQuestion = (q: AdminQuestionDto) => {
    setEditingId(null);
    setIsDuplicating(true);
    setQType(q.type);
    setPromptMarkdown(`${q.promptMarkdown} (cópia)`);
    setImageUrl(q.imageUrl ?? "");
    setExplanationMarkdown(q.explanationMarkdown ?? "");
    setSelectedTopicIds([...q.topicIds]);
    setOptions(q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })));
    showToast({
      type: "info",
      message: "Questão duplicada no formulário. Ajuste e salve para criar a cópia.",
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleExportQuestions = (format: "json" | "csv", onlySelected = false) => {
    const targetQuestions = onlySelected
      ? questions.filter((q) => selectedIds.includes(q.id))
      : filteredQuestions;
    if (targetQuestions.length === 0) {
      showToast({
        type: "info",
        message: onlySelected
          ? "Selecione pelo menos uma questão para exportar."
          : "Não há questões para exportar com o filtro atual.",
      });
      return;
    }
    const axisSlug = (axisDetail?.axis.code || axisDetail?.axis.name || "questoes")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const suffix = onlySelected ? "-selecionadas" : "";
    const filename = `questoes-${axisSlug || "eixo"}${suffix}.${format}`;

    if (format === "json") {
      const content = serializeQuestionsJson(targetQuestions, topicCodeById);
      triggerTextDownload(content, filename, "application/json;charset=utf-8");
    } else {
      const content = `\uFEFF${serializeQuestionsCsv(targetQuestions, topicCodeById)}`;
      triggerTextDownload(content, filename, "text/csv;charset=utf-8");
    }

    showToast({
      type: "success",
      message: `${targetQuestions.length} questão(ões) exportada(s) em ${format.toUpperCase()}.`,
    });
  };

  const toggleSelectQuestion = (questionId: string) => {
    setSelectedIds((prev) =>
      prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId],
    );
  };

  const handleSelectVisible = () => {
    const visibleIds = filteredQuestions.map((q) => q.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const handleBulkDelete = async () => {
    if (!selectedAxisId || selectedIds.length === 0 || bulkDeleting) return;
    if (!window.confirm(`Excluir ${selectedIds.length} questão(ões) selecionada(s) do banco?`)) {
      return;
    }
    setBulkDeleting(true);
    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) => rpcCall("admin_delete_question", { p_question_id: id })),
      );
      const removedIds = new Set(
        selectedIds.filter((_, idx) => results[idx]?.status === "fulfilled"),
      );
      const removed = removedIds.size;
      const failed = results.length - removed;
      if (editingId && removedIds.has(editingId)) {
        resetForm();
      }
      setSelectedIds([]);
      await loadAxisQuestions(selectedAxisId);
      if (failed > 0) {
        showToast({
          type: "warning",
          message: `${removed} questão(ões) removida(s); ${failed} não puderam ser excluídas.`,
        });
      } else {
        showToast({
          type: "success",
          message: `${removed} questão(ões) removida(s) em lote.`,
        });
      }
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!selectedAxisId || !window.confirm("Excluir esta questão do banco?")) return;
    try {
      await rpcCall("admin_delete_question", { p_question_id: questionId });
      if (editingId === questionId) {
        resetForm();
      }
      setSelectedIds((prev) => prev.filter((id) => id !== questionId));
      await loadAxisQuestions(selectedAxisId);
      showToast({ type: "success", message: "Questão removida." });
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao excluir questão."),
      });
    }
  };

  const handleBatchFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setBatchText(text);
      setBatchIssues([]);
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith(".csv")) {
        setBatchFormat("csv");
      } else if (lowerName.endsWith(".json")) {
        setBatchFormat("json");
      }
    } catch {
      showToast({ type: "error", message: "Não foi possível ler o arquivo selecionado." });
    } finally {
      input.value = "";
    }
  };

  const handleBatchImport = async () => {
    if (!selectedAxisId || !batchText.trim()) return;
    try {
      const parsed =
        batchFormat === "json" ? parseQuestionsJson(batchText) : parseQuestionsCsv(batchText);
      setBatchIssues(parsed.issues);
      if (parsed.issues.length > 0) {
        showToast({
          type: "warning",
          message: `${parsed.issues.length} item(ns) inválido(s) encontrado(s).`,
        });
      }
      if (parsed.questions.length === 0) {
        showToast({ type: "error", message: "Nenhuma questão válida para importar." });
        return;
      }

      const codeToTopicId = new Map<string, string>();
      (axisDetail?.topics ?? []).forEach((t) => {
        if (t.code) codeToTopicId.set(t.code.trim(), t.id);
      });

      const payload = parsed.questions.map((q) => {
        const resolvedTopicIds = [
          ...q.topicIds,
          ...q.topicCodes
            .map((code) => codeToTopicId.get(code.trim()))
            .filter((id): id is string => Boolean(id)),
        ];
        return {
          type: q.type,
          promptMarkdown: q.promptMarkdown,
          imageUrl: q.imageUrl,
          explanationMarkdown: q.explanationMarkdown,
          topicIds: Array.from(new Set(resolvedTopicIds)),
          options: q.options,
        };
      });

      const res = await rpcCall<{ importedCount: number }>("admin_import_questions_batch", {
        p_axis_id: selectedAxisId,
        p_questions: payload,
      });
      showToast({ type: "success", message: `${res.importedCount} questão(ões) importada(s)!` });
      if (parsed.issues.length === 0) {
        setBatchOpen(false);
        setBatchText("");
        setBatchIssues([]);
      }
      await loadAxisQuestions(selectedAxisId);
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro na importação em lote."),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Banco de Questões</h1>
          <p className="text-sm text-slate-600">
            As questões ficam disponíveis para todo o eixo. Depois de cadastrar, vincule-as em{" "}
            <Link to="/admin/atividades" className="font-semibold text-amber-700 hover:underline">
              Atividades
            </Link>
            .
          </p>
        </div>
        {selectedAxisId ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExportQuestions("json")}
              disabled={filteredQuestions.length === 0}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Exportar JSON
            </button>
            <button
              type="button"
              onClick={() => handleExportQuestions("csv")}
              disabled={filteredQuestions.length === 0}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={() => setBatchOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileUp className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Importar lote (JSON/CSV)
            </button>
          </div>
        ) : null}
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600">Eixo de Conhecimento</label>
        <select
          value={selectedAxisId}
          onChange={(e) => setSelectedAxisId(e.target.value)}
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

      {batchOpen && selectedAxisId ? (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Importação em Lote</h2>
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Carregar arquivo (.json/.csv/.txt)
                <input
                  type="file"
                  accept=".json,.csv,.txt"
                  onChange={(e) => void handleBatchFileUpload(e)}
                  className="sr-only"
                />
              </label>
              <select
                aria-label="Formato do lote"
                value={batchFormat}
                onChange={(e) => {
                  setBatchFormat(e.target.value as "json" | "csv");
                  setBatchIssues([]);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm"
              >
                <option value="json">Formato JSON</option>
                <option value="csv">Formato CSV</option>
              </select>
            </div>
          </div>
          <textarea
            rows={6}
            value={batchText}
            onChange={(e) => {
              setBatchText(e.target.value);
              if (batchIssues.length > 0) setBatchIssues([]);
            }}
            placeholder={
              batchFormat === "json"
                ? '[{"type":"MULTIPLE_CHOICE","promptMarkdown":"Enunciado","topicCodes":["1.1"],"options":[{"text":"A","isCorrect":true},{"text":"B","isCorrect":false}]}]'
                : "Tipo,Enunciado,Alternativa A,Alternativa B,Correta,Explicacao,Topicos"
            }
            className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs"
          />
          {batchIssues.length > 0 ? (
            <Banner
              variant="warning"
              title={`${batchIssues.length} erro(s) encontrado(s) no lote`}
              message={
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                  {batchIssues.map((issue, idx) => (
                    <li key={`${issue.index}-${idx}`}>
                      Item #{issue.index}: {issue.message}
                    </li>
                  ))}
                </ul>
              }
            />
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setBatchOpen(false);
                setBatchIssues([]);
              }}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => void handleBatchImport()}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Importar questões
            </button>
          </div>
        </div>
      ) : null}

      {selectedAxisId ? (
        <form
          ref={formRef}
          onSubmit={handleSaveQuestion}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h2 className="text-base font-semibold text-slate-900">
            {editingId
              ? "Editar questão"
              : isDuplicating
                ? "Duplicar questão (nova cópia)"
                : "Nova questão"}
          </h2>

          <div className="sm:max-w-xs">
            <label className="block text-xs font-medium text-slate-600">Tipo</label>
            <select
              value={qType}
              onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="MULTIPLE_CHOICE">Múltipla Escolha (A–E)</option>
              <option value="TRUE_FALSE">Verdadeiro ou Falso</option>
            </select>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Enunciado (Markdown + ```código```) *
              </label>
              <textarea
                rows={5}
                value={promptMarkdown}
                onChange={(e) => setPromptMarkdown(e.target.value)}
                placeholder="Digite o enunciado em Markdown..."
                className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono text-sm"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-600">Preview em tempo real</p>
              <div className="mt-1 min-h-[130px] rounded-xl border border-slate-200 bg-slate-50 p-3">
                {promptMarkdown.trim() ? (
                  <MarkdownContent content={promptMarkdown} />
                ) : (
                  <p className="text-xs text-slate-400">O preview aparecerá aqui...</p>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                URL da imagem ou Upload (Storage)
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  placeholder="https://..."
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <ImageIcon className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  {uploadingImg ? "Enviando..." : "Upload"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => void handleImageUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Explicação comentada (opcional)
              </label>
              <input
                type="text"
                value={explanationMarkdown}
                onChange={(e) => setExplanationMarkdown(e.target.value)}
                placeholder="Exibida conforme política de feedback"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {(axisDetail?.topics.length ?? 0) > 0 ? (
            <div>
              <p className="text-xs font-medium text-slate-600">Tópicos / Subtópicos</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {axisDetail?.topics.map((t) => {
                  const checked = selectedTopicIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                        checked
                          ? "border-amber-500 bg-amber-50 font-semibold text-amber-900"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedTopicIds((prev) => [...prev, t.id]);
                          } else {
                            setSelectedTopicIds((prev) => prev.filter((id) => id !== t.id));
                          }
                        }}
                        className="h-3.5 w-3.5"
                      />
                      {t.code ? `${t.code} ` : ""}
                      {t.name}
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-600">
                Alternativas (selecione a correta)
              </p>
              {qType === "MULTIPLE_CHOICE" && options.length < 5 ? (
                <button
                  type="button"
                  onClick={() => setOptions((prev) => [...prev, { text: "", isCorrect: false }])}
                  className="text-xs font-semibold text-amber-700 hover:underline"
                >
                  + Adicionar alternativa
                </button>
              ) : null}
            </div>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correct-option"
                  aria-label={`Marcar alternativa ${String.fromCharCode(65 + idx)} como correta`}
                  checked={opt.isCorrect}
                  onChange={() =>
                    setOptions((prev) => prev.map((item, i) => ({ ...item, isCorrect: i === idx })))
                  }
                />
                <input
                  type="text"
                  value={opt.text}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item)),
                    )
                  }
                  placeholder={`Alternativa ${String.fromCharCode(65 + idx)}`}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                {qType === "MULTIPLE_CHOICE" && options.length > 2 ? (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(idx)}
                    aria-label={`Remover alternativa ${String.fromCharCode(65 + idx)}`}
                    title="Remover alternativa"
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            {editingId || isDuplicating ? (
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
              {saving ? "Salvando..." : editingId ? "Atualizar questão" : "Salvar questão"}
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <LoadingState message="Carregando questões..." />
      ) : !selectedAxisId ? (
        <EmptyState
          icon={HelpCircle}
          title="Selecione um Eixo de Conhecimento"
          description="Escolha um eixo acima para visualizar ou cadastrar questões."
        />
      ) : questions.length === 0 ? (
        <EmptyState
          icon={HelpCircle}
          title="Nenhuma questão neste eixo"
          description="Cadastre sua primeira questão acima ou importe um lote JSON/CSV."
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
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar enunciado ou alternativa..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm"
                />
              </div>
              <select
                aria-label="Filtrar questões por tópico"
                value={filterTopicId}
                onChange={(e) => setFilterTopicId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Todos os tópicos</option>
                <option value="__NONE__">Sem tópico vinculado</option>
                {(axisDetail?.topics ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code ? `${t.code} — ` : ""}
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar questões por tipo"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as "ALL" | QuestionType)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">Todos os tipos</option>
                <option value="MULTIPLE_CHOICE">Múltipla Escolha</option>
                <option value="TRUE_FALSE">Verdadeiro/Falso</option>
              </select>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Exibindo {filteredQuestions.length} de {questions.length} questão(ões)
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {filteredQuestions.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleSelectVisible}
                    className="font-semibold text-slate-700 hover:underline"
                  >
                    Selecionar visíveis ({filteredQuestions.length})
                  </button>
                ) : null}
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterTopicId("");
                      setFilterType("ALL");
                    }}
                    className="font-semibold text-amber-700 hover:underline"
                  >
                    Limpar filtros
                  </button>
                ) : null}
              </div>
            </div>

            {selectedIds.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                <span className="font-semibold text-amber-950">
                  {selectedIds.length} questão(ões) selecionada(s)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportQuestions("json", true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Exportar JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportQuestions("csv", true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Exportar CSV
                  </button>
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() => void handleBulkDelete()}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {bulkDeleting ? "Excluindo..." : `Excluir selecionadas (${selectedIds.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="rounded-lg px-2 py-1 font-medium text-slate-600 hover:bg-amber-100"
                  >
                    Limpar seleção
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {filteredQuestions.length === 0 ? (
            <EmptyState
              icon={HelpCircle}
              title="Nenhuma questão corresponde aos filtros"
              description="Ajuste a busca, tópico ou tipo selecionado para visualizar questões."
            />
          ) : (
            <div className="space-y-3">
              {filteredQuestions.map((q) => {
                const isSelected = selectedIds.includes(q.id);
                return (
                  <article
                    key={q.id}
                    className={`rounded-2xl border bg-white p-5 shadow-xs transition ${
                      isSelected ? "border-amber-400 ring-1 ring-amber-200" : "border-slate-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectQuestion(q.id)}
                        aria-label="Selecionar questão"
                        className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-amber-600"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            {q.type === "TRUE_FALSE" ? "Verdadeiro/Falso" : "Múltipla Escolha"}
                          </span>
                          {q.topicIds.map((topicId) => (
                            <span
                              key={topicId}
                              className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"
                            >
                              {topicMap.get(topicId) ?? "Tópico"}
                            </span>
                          ))}
                        </div>
                        <div className="mt-2">
                          <MarkdownContent content={q.promptMarkdown} />
                        </div>
                        {q.imageUrl ? (
                          <img
                            src={q.imageUrl}
                            alt="Ilustração da questão"
                            className="mt-2 max-h-56 rounded-xl border border-slate-200 object-contain"
                          />
                        ) : null}
                        <ul className="mt-3 space-y-1 text-sm">
                          {q.options.map((o) => (
                            <li
                              key={o.id}
                              className={`rounded-lg px-2.5 py-1 ${
                                o.isCorrect
                                  ? "bg-emerald-50 font-semibold text-emerald-800"
                                  : "text-slate-600"
                              }`}
                            >
                              {o.isCorrect ? "✓ " : "• "}
                              {o.text}
                            </li>
                          ))}
                        </ul>
                        {q.explanationMarkdown ? (
                          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                            <span className="font-semibold text-slate-700">Explicação: </span>
                            <span className="line-clamp-2">{q.explanationMarkdown}</span>
                          </div>
                        ) : null}
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => handleDuplicateQuestion(q)}
                          aria-label="Duplicar questão"
                          title="Duplicar questão"
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-amber-700"
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditQuestion(q)}
                          aria-label="Editar questão"
                          title="Editar questão"
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteQuestion(q.id)}
                          aria-label="Excluir questão"
                          title="Excluir questão"
                          className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

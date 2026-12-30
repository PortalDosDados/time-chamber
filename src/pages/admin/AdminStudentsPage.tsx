import {
  Copy,
  Download,
  Flame,
  KeyRound,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { z } from "zod";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { formatRelativeStudyDate } from "@/lib/gamification";
import {
  MAX_STUDENTS_BATCH,
  exportStudentCredentialsCsv,
  formatStudentCredentialsText,
  parseStudentsBatchInput,
} from "@/lib/importers/students-batch";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type {
  AdminCreateStudentsBatchResponse,
  AdminStudentSummary,
  AdminStudentUpdateResult,
  StudentPinResetResult,
} from "@/types/domain";

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,31}$/;

const createStudentSchema = z.object({
  displayName: z.string().trim().min(2, "Informe o nome ou apelido (mínimo 2 caracteres)."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      USERNAME_REGEX,
      "O usuário deve ter entre 3 e 32 caracteres (letras minúsculas, números, '.', '_' ou '-').",
    ),
  pin: z
    .string()
    .trim()
    .refine((val) => val.length === 0 || val.length >= 4, {
      message: "O PIN opcional deve ter pelo menos 4 caracteres.",
    }),
});

export function AdminStudentsPage() {
  const { showToast } = useToast();

  const [students, setStudents] = useState<AdminStudentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const [newDisplayName, setNewDisplayName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPin, setNewPin] = useState("");
  const [creating, setCreating] = useState(false);

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchInput, setBatchInput] = useState("");
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchResult, setBatchResult] = useState<AdminCreateStudentsBatchResponse | null>(null);

  const [credentialBanner, setCredentialBanner] = useState<StudentPinResetResult | null>(null);
  const [editingStudent, setEditingStudent] = useState<AdminStudentSummary | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const studentList = await rpcCall<AdminStudentSummary[]>("admin_list_students");
      setStudents(studentList);
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao carregar estudantes."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!editingStudent) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditingStudent(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editingStudent]);

  const filteredStudents = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return students;
    return students.filter(
      (s) =>
        s.displayName.toLowerCase().includes(query) || s.username.toLowerCase().includes(query),
    );
  }, [students, searchTerm]);

  const batchParsed = useMemo(() => parseStudentsBatchInput(batchInput), [batchInput]);

  const handleBatchFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setBatchInput(text);
    } catch {
      showToast({ type: "error", message: "Não foi possível ler o arquivo selecionado." });
    } finally {
      event.target.value = "";
    }
  };

  const handleBatchCreate = async () => {
    if (batchParsed.items.length === 0) {
      showToast({
        type: "error",
        message: "Informe pelo menos 1 estudante válido antes de enviar.",
      });
      return;
    }

    if (batchParsed.items.length > MAX_STUDENTS_BATCH) {
      showToast({
        type: "error",
        message: `O lote excede o limite de ${MAX_STUDENTS_BATCH} estudantes por envio.`,
      });
      return;
    }

    setBatchSaving(true);
    try {
      const res = await rpcCall<AdminCreateStudentsBatchResponse>("admin_create_students_batch", {
        p_students: batchParsed.items,
      });
      setBatchResult(res);
      if (res.created.length > 0) {
        showToast({
          type: "success",
          message: `${res.created.length} estudante(s) cadastrado(s) em lote.`,
        });
        setBatchInput("");
        setBatchOpen(false);
        await loadData();
      } else {
        showToast({
          type: "warning",
          message: "Nenhuma conta foi criada. Verifique os avisos retornados.",
        });
      }
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao cadastrar estudantes em lote."),
      });
    } finally {
      setBatchSaving(false);
    }
  };

  const handleCopySingleCredential = async () => {
    if (!credentialBanner) return;
    try {
      await navigator.clipboard.writeText(formatStudentCredentialsText([credentialBanner]));
      showToast({ type: "success", message: "Credencial copiada para a área de transferência." });
    } catch {
      showToast({ type: "error", message: "Não foi possível copiar automaticamente." });
    }
  };

  const handleCopyBatchCredentials = async () => {
    if (!batchResult || batchResult.created.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatStudentCredentialsText(batchResult.created));
      showToast({ type: "success", message: "Credenciais copiadas para a área de transferência." });
    } catch {
      showToast({ type: "error", message: "Não foi possível copiar automaticamente." });
    }
  };

  const handleCreateStudent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const parsed = createStudentSchema.safeParse({
      displayName: newDisplayName,
      username: newUsername,
      pin: newPin,
    });

    if (!parsed.success) {
      showToast({
        type: "error",
        message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
      });
      return;
    }

    setCreating(true);
    try {
      const created = await rpcCall<StudentPinResetResult>("admin_create_student", {
        p_username: parsed.data.username,
        p_display_name: parsed.data.displayName,
        p_pin: parsed.data.pin || null,
      });
      setCredentialBanner(created);
      setNewDisplayName("");
      setNewUsername("");
      setNewPin("");
      showToast({
        type: "success",
        message: `Estudante @${created.username} cadastrado.`,
      });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao cadastrar estudante."),
      });
    } finally {
      setCreating(false);
    }
  };

  const handleOpenEditStudent = (student: AdminStudentSummary) => {
    setEditingStudent(student);
    setEditDisplayName(student.displayName);
  };

  const handleUpdateStudent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingStudent) return;
    const trimmed = editDisplayName.trim();
    if (trimmed.length < 2) {
      showToast({
        type: "error",
        message: "Informe o nome ou apelido (mínimo 2 caracteres).",
      });
      return;
    }

    setEditSaving(true);
    try {
      const updated = await rpcCall<AdminStudentUpdateResult>("admin_update_student", {
        p_student_id: editingStudent.id,
        p_display_name: trimmed,
      });
      showToast({
        type: "success",
        message: `Nome de @${updated.username} atualizado.`,
      });
      setEditingStudent(null);
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao atualizar estudante."),
      });
    } finally {
      setEditSaving(false);
    }
  };

  const handleResetPin = async (student: AdminStudentSummary) => {
    try {
      const reset = await rpcCall<StudentPinResetResult>("admin_reset_student_pin", {
        p_student_id: student.id,
      });
      setCredentialBanner(reset);
      showToast({ type: "success", message: `Novo PIN gerado para @${reset.username}.` });
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao redefinir PIN."),
      });
    }
  };

  const handleToggleActive = async (student: AdminStudentSummary) => {
    try {
      await rpcCall("admin_toggle_student_active", {
        p_student_id: student.id,
        p_active: !student.active,
      });
      showToast({
        type: "success",
        message: student.active ? "Conta desativada." : "Conta reativada.",
      });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao atualizar status."),
      });
    }
  };

  const handleDelete = async (student: AdminStudentSummary) => {
    if (!window.confirm(`Excluir o estudante ${student.displayName} (@${student.username})?`)) {
      return;
    }
    try {
      await rpcCall("admin_delete_student", { p_student_id: student.id });
      if (editingStudent?.id === student.id) {
        setEditingStudent(null);
      }
      showToast({ type: "success", message: "Estudante removido." });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao excluir estudante."),
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Estudantes</h1>
          <p className="text-sm text-slate-600">
            Cadastre estudantes com usuário e PIN inicial (sem e-mail ou CPF), acompanhe os eixos
            inscritos e redefina PINs quando necessário.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setBatchOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Users className="h-4 w-4 text-amber-600" aria-hidden="true" />
          {batchOpen ? "Fechar cadastro em lote" : "Cadastrar em lote"}
        </button>
      </div>

      {error ? <Banner variant="error" message={error} /> : null}

      {batchOpen ? (
        <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Cadastro de Estudantes em Lote
              </h2>
              <p className="text-xs text-slate-600">
                Cole 1 nome por linha ou CSV (<code>Nome;usuario;pin</code>). Usuário e PIN em
                branco são gerados automaticamente (máximo de {MAX_STUDENTS_BATCH} estudantes por
                envio).
              </p>
            </div>
            <label className="cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Carregar arquivo (.csv / .txt)
              <input
                type="file"
                accept=".csv,.txt"
                onChange={(e) => void handleBatchFileUpload(e)}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            rows={5}
            value={batchInput}
            onChange={(e) => setBatchInput(e.target.value)}
            placeholder={"Ana Clara\nBruno Lima\nCarla Souza;carla.s;123456"}
            className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs"
          />

          {batchParsed.issues.length > 0 ? (
            <Banner variant="warning" message={batchParsed.issues.slice(0, 3).join(" | ")} />
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`text-xs font-medium ${
                batchParsed.items.length > MAX_STUDENTS_BATCH ? "text-rose-700" : "text-slate-600"
              }`}
            >
              {batchParsed.items.length} de {MAX_STUDENTS_BATCH} estudante(s) pronto(s) para
              cadastro
            </span>
            <button
              type="button"
              disabled={
                batchSaving ||
                batchParsed.items.length === 0 ||
                batchParsed.items.length > MAX_STUDENTS_BATCH
              }
              onClick={() => void handleBatchCreate()}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4 text-amber-400" aria-hidden="true" />
              {batchSaving ? "Gerando contas..." : "Gerar contas em lote"}
            </button>
          </div>
        </section>
      ) : null}

      {batchResult ? (
        <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Credenciais geradas em lote ({batchResult.created.length})
              </h2>
              <p className="text-xs text-slate-600">
                Copie ou baixe o CSV para entregar os acessos aos estudantes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {batchResult.created.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyBatchCredentials()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copiar credenciais
                  </button>
                  <button
                    type="button"
                    onClick={() => exportStudentCredentialsCsv(batchResult.created)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    Baixar CSV
                  </button>
                </>
              ) : null}
              <button
                type="button"
                aria-label="Fechar credenciais em lote"
                onClick={() => setBatchResult(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {batchResult.created.length > 0 ? (
            <div className="max-h-60 overflow-y-auto rounded-xl border border-emerald-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Nome</th>
                    <th className="px-3 py-2">Usuário</th>
                    <th className="px-3 py-2">PIN Inicial</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batchResult.created.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.displayName}</td>
                      <td className="px-3 py-2 font-mono font-semibold text-amber-800">
                        @{item.username}
                      </td>
                      <td className="px-3 py-2 font-mono font-bold text-slate-900">
                        {item.tempPin}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {batchResult.errors.length > 0 ? (
            <Banner
              variant="warning"
              title={`${batchResult.errors.length} linha(s) não cadastrada(s)`}
              message={batchResult.errors
                .map((e) => `${e.displayName || `@${e.username}`}: ${e.message}`)
                .join(" | ")}
            />
          ) : null}
        </section>
      ) : null}

      {credentialBanner ? (
        <Banner
          variant="info"
          title={`Credenciais de acesso para ${credentialBanner.displayName}`}
          message={
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Usuário: @{credentialBanner.username} | PIN: {credentialBanner.tempPin}
              </span>
              <button
                type="button"
                onClick={() => void handleCopySingleCredential()}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-100"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copiar credenciais
              </button>
            </div>
          }
          onClose={() => setCredentialBanner(null)}
        />
      ) : null}

      <form
        onSubmit={handleCreateStudent}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <h2 className="text-base font-semibold text-slate-900">Novo Estudante</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="student-display-name"
              className="block text-xs font-medium text-slate-600"
            >
              Nome ou Apelido *
            </label>
            <input
              id="student-display-name"
              type="text"
              placeholder="Ex.: Ana Clara"
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="student-username" className="block text-xs font-medium text-slate-600">
              Nome de Usuário *
            </label>
            <input
              id="student-username"
              type="text"
              placeholder="Ex.: ana.clara"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value.toLowerCase())}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm lowercase placeholder:normal-case"
            />
          </div>
          <div>
            <label htmlFor="student-pin" className="block text-xs font-medium text-slate-600">
              PIN inicial (opcional)
            </label>
            <input
              id="student-pin"
              type="text"
              placeholder="Auto (6 dígitos)"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            Usuário: 3 a 32 caracteres (minúsculas, números, ponto, traço ou underline).
          </p>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {creating ? "Cadastrando..." : "Cadastrar estudante"}
          </button>
        </div>
      </form>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar por nome ou @usuário..."
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm"
        />
      </div>

      {loading ? (
        <LoadingState message="Carregando estudantes..." />
      ) : students.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhum estudante cadastrado"
          description="Use o formulário acima para criar a conta do estudante e gerar seu PIN inicial."
        />
      ) : filteredStudents.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhum estudante encontrado para o filtro aplicado."
          description="Tente outro nome ou @usuário, ou limpe a busca atual."
          action={
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Limpar filtro
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Usuário</th>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Eixos inscritos</th>
                <th className="px-4 py-3">Engajamento</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((student) => (
                <tr key={student.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-amber-800">
                    @{student.username}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{student.displayName}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {student.axes.length > 0
                      ? student.axes.map((a) => a.name).join(", ")
                      : "Nenhum eixo"}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {student.engagement ? (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 font-semibold text-slate-800">
                          <span className="inline-flex items-center gap-0.5 text-amber-700">
                            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                            {student.engagement.currentStreak}d
                          </span>
                          <span>
                            Nv. {student.engagement.level} · {student.engagement.totalXp} XP
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {student.engagement.completedReviews} rev. ·{" "}
                          {formatRelativeStudyDate(student.engagement.lastStudyAt)}
                        </p>
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(student)}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        student.active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {student.active ? "Ativo" : "Inativo"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEditStudent(student)}
                        aria-label="Editar estudante"
                        title="Editar nome do estudante"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResetPin(student)}
                        title="Redefinir PIN"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                        Reset PIN
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(student)}
                        aria-label="Excluir estudante"
                        title="Excluir estudante"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editingStudent ? (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-student-modal-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="edit-student-modal-title" className="text-lg font-bold text-slate-900">
                Editar Estudante (@{editingStudent.username})
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setEditingStudent(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleUpdateStudent} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="edit-student-display-name"
                  className="block text-sm font-medium text-slate-700"
                >
                  Nome ou Apelido *
                </label>
                <input
                  id="edit-student-display-name"
                  type="text"
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {editSaving ? "Salvando..." : "Salvar alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

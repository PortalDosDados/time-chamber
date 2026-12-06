import { KeyRound, Search, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { rpcCall } from "@/lib/supabase";
import type { AdminStudentSummary, StudentPinResetResult } from "@/types/domain";

export function AdminStudentsPage() {
  const { showToast } = useToast();

  const [students, setStudents] = useState<AdminStudentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [credentialBanner, setCredentialBanner] = useState<StudentPinResetResult | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const studentList = await rpcCall<AdminStudentSummary[]>("admin_list_students");
      setStudents(studentList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar estudantes.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredStudents = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return students;
    return students.filter(
      (s) =>
        s.displayName.toLowerCase().includes(query) || s.username.toLowerCase().includes(query),
    );
  }, [students, searchTerm]);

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
        message: err instanceof Error ? err.message : "Erro ao redefinir PIN.",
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
        message: err instanceof Error ? err.message : "Erro ao atualizar status.",
      });
    }
  };

  const handleDelete = async (student: AdminStudentSummary) => {
    if (!window.confirm(`Excluir o estudante ${student.displayName} (@${student.username})?`)) {
      return;
    }
    try {
      await rpcCall("admin_delete_student", { p_student_id: student.id });
      showToast({ type: "success", message: "Estudante removido." });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao excluir estudante.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Estudantes</h1>
        <p className="text-sm text-slate-600">
          Contas criadas via auto-cadastro. Acompanhe os eixos inscritos, ative/desative acessos ou
          redefina o PIN quando necessário.
        </p>
      </div>

      {error ? <Banner variant="error" message={error} /> : null}

      {credentialBanner ? (
        <Banner
          variant="info"
          title={`PIN temporário gerado para ${credentialBanner.displayName}`}
          message={`Usuário: @${credentialBanner.username} | PIN temporário: ${credentialBanner.tempPin}`}
          onClose={() => setCredentialBanner(null)}
        />
      ) : null}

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
      ) : filteredStudents.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhum estudante encontrado"
          description="Estudantes podem criar sua própria conta na tela inicial em Criar Conta."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Usuário</th>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Eixos inscritos</th>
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
    </div>
  );
}

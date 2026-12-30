import { BarChart3, Download, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { DiagnosticsView } from "@/components/DiagnosticsView";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { buildDiagnosticsReport } from "@/lib/diagnostics";
import { exportGradesCsv, exportGradesXlsx } from "@/lib/exporters/grades-excel";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type { AdminReportsResponse, KnowledgeAxisSummary } from "@/types/domain";

type ReportStatusFilter = "ALL" | "PASSING" | "FAILING" | "NO_GRADE";

export function AdminReportsPage() {
  const [axes, setAxes] = useState<KnowledgeAxisSummary[]>([]);
  const [selectedAxisId, setSelectedAxisId] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>("ALL");

  const [report, setReport] = useState<AdminReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    rpcCall<KnowledgeAxisSummary[]>("admin_list_axes")
      .then((list) => {
        setAxes(list);
        if (list[0]) setSelectedAxisId(list[0].id);
      })
      .catch((err) => setError(formatRpcErrorMessage(err, "Erro ao listar eixos.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedAxisId) {
      setReport(null);
      return;
    }

    setLoading(true);
    setError(null);
    setSelectedStudentId("");
    setStudentSearch("");
    setStatusFilter("ALL");
    rpcCall<AdminReportsResponse>("admin_get_reports", {
      p_axis_id: selectedAxisId,
    })
      .then(setReport)
      .catch((err) => setError(formatRpcErrorMessage(err, "Erro ao carregar relatório.")))
      .finally(() => setLoading(false));
  }, [selectedAxisId]);

  const filteredStudents = useMemo(() => {
    if (!report) return [];
    const query = studentSearch.trim().toLowerCase();
    return report.students.filter((student) => {
      if (statusFilter === "PASSING" && student.isPassing !== true) return false;
      if (statusFilter === "FAILING" && student.isPassing !== false) return false;
      if (statusFilter === "NO_GRADE" && student.isPassing !== null) return false;
      if (query) {
        return (
          student.displayName.toLowerCase().includes(query) ||
          student.username.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [report, studentSearch, statusFilter]);

  const hasGradebookFilters = Boolean(studentSearch.trim() || statusFilter !== "ALL");

  const diagnosticsReport = useMemo(() => {
    if (!report) return null;
    const filteredAnswers = selectedStudentId
      ? report.answers.filter((a) => a.studentId === selectedStudentId)
      : report.answers;

    return buildDiagnosticsReport(report.topics, filteredAnswers);
  }, [report, selectedStudentId]);

  const handleExport = (format: "xlsx" | "csv") => {
    if (!report) return;
    const payload = {
      axisName: report.axis.name,
      passingGrade: report.axis.passingGrade,
      activities: report.gradedActivities,
      students: report.students,
    };
    if (format === "xlsx") {
      void exportGradesXlsx(payload);
    } else {
      exportGradesCsv(payload);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Boletins e Diagnóstico</h1>
          <p className="text-sm text-slate-600">
            Média aritmética simples por Eixo de Conhecimento (corte padrão 7,0) e mapa de
            dificuldades por tópico.
          </p>
        </div>
        {report ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleExport("xlsx")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Download className="h-4 w-4 text-amber-400" aria-hidden="true" />
              Exportar Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => handleExport("csv")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Exportar CSV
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

      {loading ? (
        <LoadingState message="Gerando boletim e diagnóstico..." />
      ) : !report ? (
        <EmptyState
          icon={BarChart3}
          title="Selecione um Eixo de Conhecimento"
          description="Escolha um eixo acima para consultar o boletim dos inscritos e o diagnóstico."
        />
      ) : (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Boletim — {report.axis.name} (corte{" "}
              {report.axis.passingGrade.toFixed(1).replace(".", ",")})
            </h2>
            {report.students.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Nenhum estudante inscrito neste eixo ainda.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="relative sm:col-span-2">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      aria-label="Buscar estudante no boletim"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Buscar por nome ou @usuário..."
                      className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm"
                    />
                  </div>
                  <select
                    aria-label="Filtrar boletim por situação"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as ReportStatusFilter)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="ALL">Todas as situações</option>
                    <option value="PASSING">Aprovados</option>
                    <option value="FAILING">Abaixo da média</option>
                    <option value="NO_GRADE">Sem nota</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    Exibindo {filteredStudents.length} de {report.students.length} estudante(s)
                  </span>
                  {hasGradebookFilters ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStudentSearch("");
                        setStatusFilter("ALL");
                      }}
                      className="font-semibold text-amber-700 hover:underline"
                    >
                      Limpar filtros
                    </button>
                  ) : null}
                </div>

                {filteredStudents.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                    Nenhum estudante encontrado para os filtros aplicados no boletim.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5">Usuário</th>
                          <th className="px-3 py-2.5">Estudante</th>
                          {report.gradedActivities.map((act) => (
                            <th key={act.id} className="px-3 py-2.5">
                              {act.title}
                            </th>
                          ))}
                          <th className="px-3 py-2.5">Média</th>
                          <th className="px-3 py-2.5">XP no eixo</th>
                          <th className="px-3 py-2.5">Ofensiva</th>
                          <th className="px-3 py-2.5">Revisões</th>
                          <th className="px-3 py-2.5">Situação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredStudents.map((student) => (
                          <tr key={student.studentId}>
                            <td className="px-3 py-2.5 font-mono text-xs font-semibold text-amber-700">
                              @{student.username}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-slate-900">
                              {student.displayName}
                            </td>
                            {report.gradedActivities.map((act) => {
                              const grade = student.grades[act.id];
                              return (
                                <td key={act.id} className="px-3 py-2.5">
                                  {typeof grade === "number"
                                    ? grade.toFixed(2).replace(".", ",")
                                    : "—"}
                                </td>
                              );
                            })}
                            <td className="px-3 py-2.5 font-bold">
                              {student.average !== null
                                ? student.average.toFixed(2).replace(".", ",")
                                : "—"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs text-slate-700">
                              {typeof student.axisXp === "number" ? `${student.axisXp} XP` : "—"}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-amber-700">
                              {typeof student.currentStreak === "number"
                                ? `${student.currentStreak}d`
                                : "—"}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-slate-700">
                              {typeof student.completedReviews === "number"
                                ? student.completedReviews
                                : "—"}
                            </td>
                            <td className="px-3 py-2.5">
                              {student.isPassing === null ? (
                                <span className="inline-flex whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                                  Sem nota
                                </span>
                              ) : student.isPassing ? (
                                <span className="inline-flex whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                  Aprovado
                                </span>
                              ) : (
                                <span className="inline-flex whitespace-nowrap rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                                  Abaixo da média
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          {diagnosticsReport ? (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900">Diagnóstico por Tópico</h2>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Todos os inscritos consolidados</option>
                  {report.students.map((s) => (
                    <option key={s.studentId} value={s.studentId}>
                      @{s.username} — {s.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <DiagnosticsView
                report={diagnosticsReport}
                renderTopicAction={(item) =>
                  item.total > 0 && item.trafficLight !== "GREEN" ? (
                    <Link
                      to={`/admin/atividades?axisId=${encodeURIComponent(selectedAxisId)}&topicId=${encodeURIComponent(item.id)}&mode=PRACTICE`}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Criar atividade de reforço
                    </Link>
                  ) : null
                }
              />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

import { ArrowRight, BookOpen, CalendarClock, Compass, PlusCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { rpcCall } from "@/lib/supabase";
import type { StudentDashboardResponse } from "@/types/domain";

export function StudentDashboardPage() {
  const { showToast } = useToast();

  const [data, setData] = useState<StudentDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await rpcCall<StudentDashboardResponse>("student_get_dashboard");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar seus eixos de estudo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleEnroll = async (axisId: string, axisName: string) => {
    setEnrollingId(axisId);
    try {
      await rpcCall("student_enroll_axis", { p_axis_id: axisId });
      showToast({
        type: "success",
        title: "Inscrição realizada!",
        message: `Você agora tem acesso ao eixo ${axisName}.`,
      });
      await loadDashboard();
    } catch (err) {
      showToast({
        type: "error",
        message: err instanceof Error ? err.message : "Não foi possível concluir a inscrição.",
      });
    } finally {
      setEnrollingId(null);
    }
  };

  if (loading) return <LoadingState message="Carregando Eixos de Conhecimento..." />;
  if (error || !data) {
    return <Banner variant="error" message={error ?? "Erro ao carregar painel do estudante."} />;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Meus Eixos de Conhecimento</h1>
        <p className="text-sm text-slate-600">
          Estude nos eixos em que você está inscrito ou explore novos temas publicados abaixo.
        </p>
      </div>

      {data.pendingActivities.length > 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-amber-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-amber-950">
              Atividades pendentes ({data.pendingActivities.length})
            </h2>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {data.pendingActivities.map((act) => (
              <Link
                key={act.id}
                to={`/aluno/atividades/${act.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 transition hover:border-amber-400"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{act.title}</p>
                  <p className="truncate text-xs text-slate-500">
                    {act.axisName} · {act.mode === "GRADED" ? "Avaliativa" : "Treino"}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Eixos em andamento</h2>
        {data.enrolledAxes.length === 0 ? (
          <EmptyState
            icon={Compass}
            title="Você ainda não se inscreveu em nenhum eixo"
            description="Escolha um Eixo de Conhecimento disponível na seção abaixo para começar a praticar."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {data.enrolledAxes.map((axis) => (
              <Link
                key={axis.id}
                to={`/aluno/eixos/${axis.id}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-amber-400"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      {axis.code ? (
                        <span className="font-mono text-xs font-semibold text-amber-700">
                          {axis.code}
                        </span>
                      ) : null}
                      <h3 className="text-lg font-bold text-slate-900">{axis.name}</h3>
                    </div>
                    <div className="text-right">
                      {axis.average !== null ? (
                        <span
                          className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${
                            axis.isPassing
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          Média {axis.average.toFixed(1).replace(".", ",")}
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                          Sem média
                        </span>
                      )}
                    </div>
                  </div>
                  {axis.description ? (
                    <p className="mt-2 line-clamp-2 text-xs text-slate-600">{axis.description}</p>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>
                    Avaliativas: {axis.completedGradedActivities}/{axis.totalGradedActivities} ·
                    Corte {axis.passingGrade.toFixed(1).replace(".", ",")}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Abrir
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {data.availableAxes.length > 0 ? (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Explorar Eixos de Conhecimento</h2>
            <p className="text-xs text-slate-500">
              Inscrição livre e imediata nos eixos publicados da plataforma.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {data.availableAxes.map((axis) => (
              <article
                key={axis.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  {axis.code ? (
                    <span className="font-mono text-xs font-semibold text-amber-700">
                      {axis.code}
                    </span>
                  ) : null}
                  <h3 className="text-lg font-bold text-slate-900">{axis.name}</h3>
                  {axis.description ? (
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">{axis.description}</p>
                  ) : null}
                  <p className="mt-3 text-xs text-slate-500">
                    {axis.topicCount} tópico(s) · {axis.activityCount} atividade(s) ·{" "}
                    {axis.enrolledCount} inscrito(s)
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={enrollingId === axis.id}
                    onClick={() => void handleEnroll(axis.id, axis.name)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                  >
                    <PlusCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    {enrollingId === axis.id ? "Inscrevendo..." : "Inscrever-se"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

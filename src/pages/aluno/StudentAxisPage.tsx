import { ArrowLeft, ClipboardCheck, LogOut, PlayCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { rpcCall } from "@/lib/supabase";
import type { StudentAxisActivityItem, StudentAxisDetailResponse } from "@/types/domain";

function ActivityCard({ act }: { act: StudentAxisActivityItem }) {
  const attemptsDone = act.attempts.filter((a) => a.status === "SUBMITTED").length;
  const reachedMax =
    act.maxAttempts !== null && attemptsDone >= act.maxAttempts && !act.inProgressAttemptId;

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                act.mode === "GRADED" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"
              }`}
            >
              {act.mode === "GRADED" ? "Avaliativa" : "Treino"}
            </span>
            <span className="text-xs text-slate-500">{act.questionCount} questão(ões)</span>
          </div>
          <h3 className="mt-1.5 text-base font-bold text-slate-900">{act.title}</h3>
          {act.description ? (
            <p className="mt-1 text-xs text-slate-600">{act.description}</p>
          ) : null}
        </div>

        <div className="text-right">
          {act.resolvedGrade !== null ? (
            <span className="inline-block rounded-lg bg-slate-100 px-3 py-1 text-xs font-bold text-slate-900">
              Nota: {act.resolvedGrade.toFixed(2).replace(".", ",")}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <span className="text-xs text-slate-500">
          Tentativas: {attemptsDone}
          {act.maxAttempts !== null ? `/${act.maxAttempts}` : " (ilimitadas)"}
        </span>

        <div className="flex flex-wrap gap-2">
          {act.attempts
            .filter((a) => a.status === "SUBMITTED" && a.canViewReview)
            .slice(0, 1)
            .map((a) => (
              <Link
                key={a.id}
                to={`/aluno/tentativas/${a.id}`}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Ver revisão
              </Link>
            ))}

          {!reachedMax ? (
            <Link
              to={`/aluno/atividades/${act.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <PlayCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
              {act.inProgressAttemptId ? "Retomar" : "Iniciar"}
            </Link>
          ) : (
            <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
              Limite atingido
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

export function StudentAxisPage() {
  const { axisId } = useParams<{ axisId: string }>();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<StudentAxisDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAxis = useCallback(async () => {
    if (!axisId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await rpcCall<StudentAxisDetailResponse>("student_get_axis_detail", {
        p_axis_id: axisId,
      });
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar eixo de conhecimento.");
    } finally {
      setLoading(false);
    }
  }, [axisId]);

  useEffect(() => {
    void loadAxis();
  }, [loadAxis]);

  const handleUnenroll = async () => {
    if (!axisId || !detail) return;
    if (!window.confirm(`Deseja sair do eixo "${detail.axis.name}"?`)) return;
    try {
      await rpcCall("student_unenroll_axis", { p_axis_id: axisId });
      showToast({ type: "info", message: `Inscrição removida de ${detail.axis.name}.` });
      navigate("/aluno", { replace: true });
    } catch (err) {
      showToast({
        type: "error",
        message: err instanceof Error ? err.message : "Não foi possível sair do eixo.",
      });
    }
  };

  if (loading) return <LoadingState message="Carregando atividades do eixo..." />;
  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link
          to="/aluno"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar para Meus Eixos
        </Link>
        <Banner variant="error" message={error ?? "Eixo de Conhecimento indisponível."} />
      </div>
    );
  }

  const graded = detail.activities.filter((a) => a.mode === "GRADED");
  const practice = detail.activities.filter((a) => a.mode === "PRACTICE");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/aluno"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar para Meus Eixos
        </Link>

        <button
          type="button"
          onClick={() => void handleUnenroll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sair do eixo
        </button>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            {detail.axis.code ? (
              <span className="font-mono text-xs font-semibold text-amber-700">
                {detail.axis.code}
              </span>
            ) : null}
            <h1 className="text-2xl font-bold text-slate-900">{detail.axis.name}</h1>
            {detail.axis.description ? (
              <p className="mt-1 text-sm text-slate-600">{detail.axis.description}</p>
            ) : null}
          </div>

          <div className="rounded-xl bg-slate-50 px-4 py-2.5 text-right">
            <p className="text-xs text-slate-500">
              Média (corte {detail.axis.passingGrade.toFixed(1).replace(".", ",")})
            </p>
            <p
              className={`text-2xl font-bold ${
                detail.axis.average === null
                  ? "text-slate-700"
                  : detail.axis.isPassing
                    ? "text-emerald-600"
                    : "text-rose-600"
              }`}
            >
              {detail.axis.average !== null
                ? detail.axis.average.toFixed(2).replace(".", ",")
                : "—"}
            </p>
          </div>
        </div>
      </section>

      {detail.activities.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Nenhuma atividade publicada"
          description="Assim que novas listas ou avaliações forem publicadas neste eixo, elas aparecerão aqui."
        />
      ) : (
        <div className="space-y-6">
          {graded.length > 0 ? (
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Avaliações ({graded.length})
              </h2>
              <div className="space-y-3">
                {graded.map((act) => (
                  <ActivityCard key={act.id} act={act} />
                ))}
              </div>
            </section>
          ) : null}

          {practice.length > 0 ? (
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Treinos Livres ({practice.length})
              </h2>
              <div className="space-y-3">
                {practice.map((act) => (
                  <ActivityCard key={act.id} act={act} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

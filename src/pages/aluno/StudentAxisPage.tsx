import {
  ArrowLeft,
  Circle,
  ClipboardCheck,
  Flame,
  Layers,
  LogOut,
  PlayCircle,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useToast } from "@/contexts/ToastContext";
import { rpcCall, formatRpcErrorMessage } from "@/lib/supabase";
import type {
  StudentAxisActivityItem,
  StudentAxisDetailResponse,
  StudentAxisRankingResponse,
  StudentTopicProgressItem,
} from "@/types/domain";

function ActivityCard({ act }: { act: StudentAxisActivityItem }) {
  const nowMs = Date.now();
  const attemptsDone = act.attempts.filter((a) => a.status === "SUBMITTED").length;
  const hasInProgress = Boolean(act.inProgressAttemptId);
  const reachedMax = act.maxAttempts !== null && attemptsDone >= act.maxAttempts && !hasInProgress;
  const isEmpty = act.questionCount === 0;
  const startsAtMs = act.startsAt ? new Date(act.startsAt).getTime() : null;
  const endsAtMs = act.endsAt ? new Date(act.endsAt).getTime() : null;
  const isBeforeStart = startsAtMs !== null && !Number.isNaN(startsAtMs) && nowMs < startsAtMs;
  const isAfterEnd = endsAtMs !== null && !Number.isNaN(endsAtMs) && nowMs > endsAtMs;
  const reviewAttempts = act.attempts.filter((a) => a.status === "SUBMITTED" && a.canViewReview);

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
          {act.startsAt || act.endsAt ? (
            <p className="mt-1 text-[11px] text-slate-500">
              {act.startsAt ? `Abre: ${new Date(act.startsAt).toLocaleString("pt-BR")}` : ""}
              {act.startsAt && act.endsAt ? " · " : ""}
              {act.endsAt ? `Prazo: ${new Date(act.endsAt).toLocaleString("pt-BR")}` : ""}
            </p>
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

        <div className="flex flex-wrap items-center gap-2">
          {reviewAttempts.map((a) => (
            <Link
              key={a.id}
              to={`/aluno/tentativas/${a.id}`}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {reviewAttempts.length > 1 ? `Ver revisão #${a.attemptNumber}` : "Ver revisão"}
            </Link>
          ))}

          {hasInProgress ? (
            <Link
              to={`/aluno/atividades/${act.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <PlayCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
              Retomar
            </Link>
          ) : isEmpty ? (
            <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
              Em preparação
            </span>
          ) : isBeforeStart ? (
            <span className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
              Ainda não aberta
            </span>
          ) : isAfterEnd ? (
            <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
              Prazo encerrado
            </span>
          ) : reachedMax ? (
            <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
              Limite atingido
            </span>
          ) : (
            <Link
              to={`/aluno/atividades/${act.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <PlayCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
              Iniciar
            </Link>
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
  const [ranking, setRanking] = useState<StudentAxisRankingResponse | null>(null);
  const [rankingPeriod, setRankingPeriod] = useState<"weekly" | "allTime">("weekly");
  const [togglingRanking, setTogglingRanking] = useState(false);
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
      try {
        const rankRes = await rpcCall<StudentAxisRankingResponse>("student_get_axis_ranking", {
          p_axis_id: axisId,
        });
        setRanking(rankRes);
      } catch {
        setRanking(null);
      }
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao carregar eixo de conhecimento."));
    } finally {
      setLoading(false);
    }
  }, [axisId]);

  const handleToggleRanking = async (nextOptIn: boolean) => {
    if (!axisId || togglingRanking) return;
    setTogglingRanking(true);
    try {
      await rpcCall("student_toggle_ranking_opt_in", {
        p_axis_id: axisId,
        p_opt_in: nextOptIn,
      });
      const rankRes = await rpcCall<StudentAxisRankingResponse>("student_get_axis_ranking", {
        p_axis_id: axisId,
      });
      setRanking(rankRes);
      setDetail((prev) => (prev ? { ...prev, showInRanking: nextOptIn } : prev));
      showToast({
        type: "success",
        message: nextOptIn
          ? "Você entrou no ranking deste eixo."
          : "Sua participação no ranking foi ocultada.",
      });
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao atualizar preferência de ranking."),
      });
    } finally {
      setTogglingRanking(false);
    }
  };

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
        message: formatRpcErrorMessage(err, "Não foi possível sair do eixo."),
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
  const topicProgress = detail.topicProgress ?? [];
  const topicById = new Map<string, StudentTopicProgressItem>();
  for (const topic of topicProgress) {
    topicById.set(topic.topicId, topic);
  }
  const rootTopics = topicProgress.filter(
    (t) => !t.parentTopicId || t.parentTopicId === t.topicId || !topicById.has(t.parentTopicId),
  );
  const subTopicsByParent = new Map<string, StudentTopicProgressItem[]>();
  for (const topic of topicProgress) {
    if (
      topic.parentTopicId &&
      topic.parentTopicId !== topic.topicId &&
      topicById.has(topic.parentTopicId)
    ) {
      const list = subTopicsByParent.get(topic.parentTopicId) ?? [];
      list.push(topic);
      subTopicsByParent.set(topic.parentTopicId, list);
    }
  }
  const orderedTopics: Array<{ item: StudentTopicProgressItem; depth: number }> = [];
  const visitedTopicIds = new Set<string>();
  const visitTopicNode = (node: StudentTopicProgressItem, depth: number) => {
    if (visitedTopicIds.has(node.topicId)) return;
    visitedTopicIds.add(node.topicId);
    orderedTopics.push({ item: node, depth });
    for (const child of subTopicsByParent.get(node.topicId) ?? []) {
      visitTopicNode(child, depth + 1);
    }
  };
  for (const root of rootTopics) {
    visitTopicNode(root, 0);
  }
  for (const orphan of topicProgress) {
    if (!visitedTopicIds.has(orphan.topicId)) {
      visitTopicNode(orphan, 0);
    }
  }

  const weakQuestionsAvailable = detail.weakQuestionsCount ?? 0;
  const activeRankingRows = ranking
    ? rankingPeriod === "weekly"
      ? ranking.weekly
      : ranking.allTime
    : [];
  const showInRanking = ranking?.showInRanking ?? detail.showInRanking ?? false;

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

      <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-amber-950">
              <Sparkles className="h-4 w-4 text-amber-700" aria-hidden="true" />
              Revisão Guiada de Pontos Fracos
            </div>
            <p className="text-xs text-amber-900/90">
              Pratique questões que você errou e tópicos críticos com feedback imediato, sem alterar
              suas notas oficiais.
            </p>
          </div>
          {weakQuestionsAvailable > 0 ? (
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/aluno/eixos/${detail.axis.id}/revisao?limit=5`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <PlayCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Revisão rápida (5 questões)
              </Link>
              <Link
                to={`/aluno/eixos/${detail.axis.id}/revisao?limit=10`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100/60"
              >
                Revisão completa (10 questões)
              </Link>
            </div>
          ) : (
            <span className="rounded-xl bg-white/80 px-3 py-1.5 text-xs font-medium text-amber-900">
              Nenhuma questão elegível para revisão no momento
            </span>
          )}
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

      {orderedTopics.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">Trilha de Domínio por Tópico</h2>
            </div>
            <span className="text-xs text-slate-500">
              Baseado nas atividades oficiais (+ reforço na Revisão Guiada)
            </span>
          </div>

          <div className="mt-5">
            {orderedTopics.map(({ item, depth }, idx) => {
              const pct = item.officialAccuracyPct;
              const isMastered = pct !== null && pct >= 70;
              const isMedium = pct !== null && pct >= 50 && pct < 70;
              const isLow = pct !== null && pct < 50;
              const isLast = idx === orderedTopics.length - 1;
              const barColor =
                pct === null
                  ? "bg-slate-300"
                  : isMastered
                    ? "bg-emerald-500"
                    : isMedium
                      ? "bg-amber-500"
                      : "bg-rose-500";
              const nodeColor = isMastered
                ? "bg-emerald-500 text-white shadow-xs"
                : isMedium
                  ? "bg-amber-500 text-white shadow-xs"
                  : isLow
                    ? "bg-rose-500 text-white shadow-xs"
                    : "border-2 border-slate-300 bg-slate-100 text-slate-400";
              const connectorColor = isMastered ? "bg-emerald-300" : "bg-slate-200";
              return (
                <div key={item.topicId} className="flex gap-3">
                  <div className="flex w-10 shrink-0 flex-col items-center">
                    <div
                      aria-label={
                        isMastered
                          ? "Tópico dominado"
                          : isMedium
                            ? "Tópico em evolução"
                            : isLow
                              ? "Tópico para reforçar"
                              : "Tópico sem tentativas"
                      }
                      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${
                        depth > 0 ? "h-8 w-8 text-[10px]" : "h-10 w-10 text-[11px]"
                      } ${nodeColor}`}
                    >
                      {isMastered ? (
                        <Star
                          className={`${depth > 0 ? "h-4 w-4" : "h-5 w-5"} fill-current`}
                          aria-hidden="true"
                        />
                      ) : pct !== null ? (
                        `${Math.round(pct)}%`
                      ) : (
                        <Circle
                          className={depth > 0 ? "h-3.5 w-3.5" : "h-4 w-4"}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    {!isLast ? (
                      <div className={`my-1 w-0.5 flex-1 min-h-4 ${connectorColor}`} />
                    ) : null}
                  </div>

                  <div
                    style={depth > 0 ? { paddingLeft: `${Math.min(depth, 5) * 12}px` } : undefined}
                    className={`min-w-0 flex-1 ${!isLast ? "pb-4" : "pb-1"}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        {item.code ? `${item.code} — ` : ""}
                        {item.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-slate-600">
                        {item.reviewTotal > 0 ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            Revisão: {item.reviewCorrect}/{item.reviewTotal}
                          </span>
                        ) : null}
                        <span className="font-semibold text-slate-800">
                          {pct !== null
                            ? `${pct.toFixed(0)}% (${item.officialCorrect}/${item.officialTotal})`
                            : "Sem tentativas"}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${pct !== null ? Math.max(4, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {ranking ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">Ranking do Eixo</h2>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showInRanking}
                disabled={togglingRanking}
                onChange={(e) => void handleToggleRanking(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-amber-600"
              />
              Participar do ranking deste eixo
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Exibe apenas seu nome de exibição para quem optar por participar.
            </p>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setRankingPeriod("weekly")}
                className={`rounded-lg px-3 py-1 transition ${
                  rankingPeriod === "weekly"
                    ? "bg-slate-900 text-amber-400"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Semanal (7 dias)
              </button>
              <button
                type="button"
                onClick={() => setRankingPeriod("allTime")}
                className={`rounded-lg px-3 py-1 transition ${
                  rankingPeriod === "allTime"
                    ? "bg-slate-900 text-amber-400"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Geral
              </button>
            </div>
          </div>

          {activeRankingRows.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              Nenhum participante optou por aparecer no ranking deste eixo ainda.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {activeRankingRows.map((entry) => (
                <div
                  key={entry.studentId}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm ${
                    entry.isCurrentUser ? "bg-amber-50/70 font-semibold" : "bg-white"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-6 text-center font-mono text-xs font-bold text-slate-500">
                      #{entry.rank}
                    </span>
                    <span className="truncate text-slate-900">
                      {entry.displayName}
                      {entry.isCurrentUser ? " (Você)" : ""}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      Nv. {entry.level}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs">
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                      {entry.currentStreak}d
                    </span>
                    <span className="font-mono font-bold text-slate-900">{entry.xp} XP</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}

import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  Compass,
  Flame,
  PlusCircle,
  Sparkles,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { CelebrationBurst } from "@/components/CelebrationBurst";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { getLevelInfo, getUnlockedBadges } from "@/lib/gamification";
import { rpcCall } from "@/lib/supabase";
import type { StudentDashboardResponse } from "@/types/domain";

const GAMIFICATION_SEEN_PREFIX = "sala_do_templo_gamification_seen:";

interface SeenGamificationState {
  level: number;
  unlockedIds: string[];
}

function getSeenKey(userId: string): string {
  return `${GAMIFICATION_SEEN_PREFIX}${userId}`;
}

function readSeenGamification(userId: string): SeenGamificationState | null {
  try {
    const raw = window.localStorage.getItem(getSeenKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Partial<SeenGamificationState>;
    if (typeof record.level !== "number" || !Array.isArray(record.unlockedIds)) return null;
    return {
      level: record.level,
      unlockedIds: record.unlockedIds.filter((id): id is string => typeof id === "string"),
    };
  } catch {
    return null;
  }
}

function writeSeenGamification(userId: string, state: SeenGamificationState): void {
  try {
    window.localStorage.setItem(getSeenKey(userId), JSON.stringify(state));
  } catch {
    // Ignora falhas de acesso/quota ao localStorage.
  }
}

export function StudentDashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<StudentDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<{
    newLevel: number | null;
    newLevelTitle: string | null;
    newBadges: string[];
  } | null>(null);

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

  useEffect(() => {
    if (!user?.id || !data?.gamification) return;
    const levelInfo = getLevelInfo(data.gamification.totalXp);
    const unlockedBadges = getUnlockedBadges(data.gamification).filter((b) => b.unlocked);
    const currentState: SeenGamificationState = {
      level: levelInfo.level,
      unlockedIds: unlockedBadges.map((b) => b.id),
    };

    const prev = readSeenGamification(user.id);
    if (!prev) {
      writeSeenGamification(user.id, currentState);
      return;
    }

    const leveledUp = levelInfo.level > prev.level;
    const prevSet = new Set(prev.unlockedIds);
    const freshBadges = unlockedBadges.filter((b) => !prevSet.has(b.id)).map((b) => b.label);

    if (leveledUp || freshBadges.length > 0) {
      setCelebration({
        newLevel: leveledUp ? levelInfo.level : null,
        newLevelTitle: leveledUp ? levelInfo.title : null,
        newBadges: freshBadges,
      });
    }
  }, [data?.gamification, user?.id]);

  const handleDismissCelebration = () => {
    if (user?.id && data?.gamification) {
      const levelInfo = getLevelInfo(data.gamification.totalXp);
      const unlockedIds = getUnlockedBadges(data.gamification)
        .filter((b) => b.unlocked)
        .map((b) => b.id);
      writeSeenGamification(user.id, { level: levelInfo.level, unlockedIds });
    }
    setCelebration(null);
  };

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

  const gamification = data.gamification;
  const levelInfo = gamification ? getLevelInfo(gamification.totalXp) : null;
  const badges = gamification ? getUnlockedBadges(gamification) : [];
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Meus Eixos de Conhecimento</h1>
        <p className="text-sm text-slate-600">
          Estude nos eixos em que você está inscrito ou explore novos temas publicados abaixo.
        </p>
      </div>

      {celebration ? (
        <section
          role="status"
          aria-live="polite"
          className="animate-chamber-pop relative overflow-hidden rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-xs"
        >
          <CelebrationBurst />
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-950">
                <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                {celebration.newLevel
                  ? `Parabéns! Você alcançou o Nível ${celebration.newLevel} · ${celebration.newLevelTitle}`
                  : "Nova conquista desbloqueada!"}
              </p>
              {celebration.newBadges.length > 0 ? (
                <p className="text-xs text-amber-900">
                  Conquista(s):{" "}
                  <span className="font-semibold">{celebration.newBadges.join(", ")}</span>
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={handleDismissCelebration}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Entendi
            </button>
          </div>
        </section>
      ) : null}

      {gamification && levelInfo ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="flex items-center gap-3.5 rounded-xl bg-amber-50/80 p-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                <Flame className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-amber-900">Ofensiva diária</p>
                <p className="text-xl font-bold text-slate-900">
                  {gamification.currentStreak} dia(s)
                </p>
                <p className="text-xs text-slate-600">
                  Recorde: {gamification.bestStreak} ·{" "}
                  <span
                    className={`whitespace-nowrap ${
                      gamification.studiedToday
                        ? "font-semibold text-emerald-700"
                        : "font-medium text-amber-800"
                    }`}
                  >
                    {gamification.studiedToday ? "Estudou hoje" : "Estude hoje para manter"}
                  </span>
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  Nível {levelInfo.level} · {levelInfo.title}
                </span>
                <span className="font-mono text-xs font-bold text-amber-700">
                  {gamification.totalXp} XP
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all"
                  style={{ width: `${levelInfo.progressPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {levelInfo.currentLevelXp}/{levelInfo.nextLevelXp} XP para o próximo nível
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Award className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  Conquistas
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  {unlockedCount}/{badges.length}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {badges.map((badge) => (
                  <span
                    key={badge.id}
                    title={badge.description}
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      badge.unlocked
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200/70 text-slate-400"
                    }`}
                  >
                    {badge.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : null}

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

                  {typeof axis.topicMasteryPct === "number" ? (
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>Domínio dos tópicos</span>
                        <span className="font-semibold text-slate-800">
                          {axis.topicMasteryPct.toFixed(0)}% ({axis.answeredQuestionsCount ?? 0}{" "}
                          resp.)
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${
                            axis.topicMasteryPct >= 70
                              ? "bg-emerald-500"
                              : axis.topicMasteryPct >= 50
                                ? "bg-amber-500"
                                : "bg-rose-500"
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, axis.topicMasteryPct))}%` }}
                        />
                      </div>
                    </div>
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

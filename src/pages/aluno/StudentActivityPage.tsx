import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Flame,
  Loader2,
  RotateCcw,
  Send,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { CelebrationBurst } from "@/components/CelebrationBurst";
import { LoadingState } from "@/components/LoadingState";
import { MarkdownContent } from "@/components/MarkdownContent";
import { useToast } from "@/contexts/ToastContext";
import { computeAnswerStreak } from "@/lib/gamification";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type {
  ImmediateQuestionFeedback,
  StudentAttemptResultResponse,
  StudentSaveAnswerResponse,
  StudentStartAttemptResponse,
} from "@/types/domain";

type SaveStatus = "idle" | "saving" | "saved" | "error";

const OPTION_LETTERS = ["A", "B", "C", "D", "E"] as const;
const REVIEW_FLAGS_PREFIX = "sala_do_templo_review_flags:";

function getReviewFlagsKey(attemptId: string): string {
  return `${REVIEW_FLAGS_PREFIX}${attemptId}`;
}

function loadReviewFlags(attemptId: string): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(getReviewFlagsKey(attemptId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === true) result[key] = true;
    }
    return result;
  } catch {
    return {};
  }
}

function saveReviewFlags(attemptId: string, flags: Record<string, boolean>): void {
  try {
    const active = Object.fromEntries(Object.entries(flags).filter(([, v]) => v));
    if (Object.keys(active).length === 0) {
      window.localStorage.removeItem(getReviewFlagsKey(attemptId));
    } else {
      window.localStorage.setItem(getReviewFlagsKey(attemptId), JSON.stringify(active));
    }
  } catch {
    // Ignora falhas de quota/acesso ao localStorage.
  }
}

function clearReviewFlags(attemptId: string): void {
  try {
    window.localStorage.removeItem(getReviewFlagsKey(attemptId));
  } catch {
    // Ignora falhas de acesso ao localStorage.
  }
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function StudentActivityPage() {
  const { activityId, attemptId } = useParams<{ activityId?: string; attemptId?: string }>();
  const { showToast } = useToast();

  const [session, setSession] = useState<StudentStartAttemptResponse | null>(null);
  const [result, setResult] = useState<StudentAttemptResultResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [reviewFlags, setReviewFlags] = useState<Record<string, boolean>>({});
  const [immediateFeedback, setImmediateFeedback] = useState<
    Record<string, ImmediateQuestionFeedback>
  >({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const saveStatusRef = useRef<SaveStatus>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [failedSave, setFailedSave] = useState<{ questionId: string; optionId: string } | null>(
    null,
  );
  const [activityClosedByServer, setActivityClosedByServer] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setResult(null);
    setSession(null);
    setAnswers({});
    setImmediateFeedback({});
    setCurrentIdx(0);
    setReviewFlags({});
    setSaveStatus("idle");
    saveStatusRef.current = "idle";
    setSaveError(null);
    setFailedSave(null);
    setActivityClosedByServer(false);
    setShowConfirmModal(false);

    if (attemptId) {
      rpcCall<StudentAttemptResultResponse>("student_get_attempt_result", {
        p_attempt_id: attemptId,
      })
        .then(setResult)
        .catch((err) => {
          setError(formatRpcErrorMessage(err, "Erro ao carregar resultado."));
        })
        .finally(() => setLoading(false));
      return;
    }

    if (activityId) {
      rpcCall<StudentStartAttemptResponse>("student_start_attempt", {
        p_activity_id: activityId,
      })
        .then((res) => {
          setSession(res);
          setAnswers(res.answers ?? {});
          setImmediateFeedback(res.immediateFeedback ?? {});
          setReviewFlags(loadReviewFlags(res.attempt.id));
          setNowMs(Date.now());
        })
        .catch((err) => {
          setError(formatRpcErrorMessage(err, "Não foi possível iniciar a atividade."));
        })
        .finally(() => setLoading(false));
    }
  }, [activityId, attemptId]);

  // Cronômetro atualizado a cada segundo enquanto a tentativa estiver ativa.
  useEffect(() => {
    if (!session || result) return;
    const timerId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [session, result]);

  const handleToggleReviewFlag = useCallback(
    (questionId: string) => {
      if (!session) return;
      setReviewFlags((prev) => {
        const next = { ...prev, [questionId]: !prev[questionId] };
        saveReviewFlags(session.attempt.id, next);
        return next;
      });
    },
    [session],
  );

  const answersRef = useRef<Record<string, string>>({});
  answersRef.current = answers;

  const persistAnswer = useCallback(
    async (questionId: string, optionId: string) => {
      if (!session || activityClosedByServer) return;

      const previousOptionId = answersRef.current[questionId];
      setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
      saveStatusRef.current = "saving";
      setSaveStatus("saving");
      setSaveError(null);
      setFailedSave(null);

      try {
        const res = await rpcCall<StudentSaveAnswerResponse>("student_save_answer", {
          p_attempt_id: session.attempt.id,
          p_question_id: questionId,
          p_option_id: optionId,
        });

        if (res.feedback) {
          const feedback = res.feedback;
          setImmediateFeedback((prev) => ({ ...prev, [questionId]: feedback }));
        }
        saveStatusRef.current = "saved";
        setSaveStatus("saved");
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : "";
        const isClosedError =
          rawMessage.toUpperCase().includes("ACTIVITY_CLOSED") ||
          (typeof err === "object" &&
            err !== null &&
            "code" in err &&
            String((err as { code?: unknown }).code).toUpperCase() === "ACTIVITY_CLOSED");
        const message = formatRpcErrorMessage(err, "Erro ao salvar resposta.");
        saveStatusRef.current = "error";
        setSaveStatus("error");
        setSaveError(message);

        if (isClosedError) {
          setActivityClosedByServer(true);
          setAnswers((prev) => {
            const next = { ...prev };
            if (previousOptionId !== undefined) {
              next[questionId] = previousOptionId;
            } else {
              delete next[questionId];
            }
            return next;
          });
          setFailedSave(null);
        } else {
          setFailedSave({ questionId, optionId });
        }

        showToast({ type: "error", message });
      }
    },
    [activityClosedByServer, session, showToast],
  );

  const handleSelectOption = useCallback(
    (questionId: string, optionId: string) => {
      if (!session || activityClosedByServer || saveStatusRef.current === "saving") return;
      void persistAnswer(questionId, optionId);
    },
    [activityClosedByServer, persistAnswer, session],
  );

  // Atalhos de teclado: ←/→ navegam, A–E / 1–5 selecionam alternativa, Escape fecha modal.
  useEffect(() => {
    if (!session || result) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && showConfirmModal) {
        event.preventDefault();
        setShowConfirmModal(false);
        return;
      }

      if (showConfirmModal || event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setCurrentIdx((idx) => Math.max(0, idx - 1));
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        setCurrentIdx((idx) => Math.min(session.questions.length - 1, idx + 1));
        return;
      }

      const question = session.questions[currentIdx];
      if (!question) return;

      let optionIndex = -1;
      if (/^[1-5]$/.test(event.key)) {
        optionIndex = Number(event.key) - 1;
      } else {
        const upper = event.key.toUpperCase();
        optionIndex = OPTION_LETTERS.indexOf(upper as (typeof OPTION_LETTERS)[number]);
      }

      if (optionIndex >= 0 && optionIndex < question.options.length) {
        event.preventDefault();
        handleSelectOption(question.id, question.options[optionIndex].id);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentIdx, handleSelectOption, result, session, showConfirmModal]);

  const handleConfirmSubmit = async () => {
    if (!session) return;

    setSubmitting(true);
    try {
      const res = await rpcCall<StudentAttemptResultResponse>("student_submit_attempt", {
        p_attempt_id: session.attempt.id,
      });
      clearReviewFlags(session.attempt.id);
      setReviewFlags({});
      setShowConfirmModal(false);
      setResult(res);
      showToast({
        type: "success",
        title: "Atividade enviada!",
        message: `Nota obtida: ${res.attempt.score.toFixed(2).replace(".", ",")}`,
      });
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao finalizar tentativa."),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const timerInfo = useMemo(() => {
    if (!session) return null;
    const startedMs = new Date(session.attempt.startedAt).getTime();
    const elapsedSeconds = Number.isNaN(startedMs) ? 0 : Math.max(0, (nowMs - startedMs) / 1000);

    let remainingSeconds: number | null = null;
    if (session.activity.endsAt) {
      const endsMs = new Date(session.activity.endsAt).getTime();
      if (!Number.isNaN(endsMs)) {
        remainingSeconds = Math.floor((endsMs - nowMs) / 1000);
      }
    }

    return {
      elapsedFormatted: formatDuration(elapsedSeconds),
      remainingSeconds,
      remainingFormatted: remainingSeconds !== null ? formatDuration(remainingSeconds) : null,
      isExpired: remainingSeconds !== null && remainingSeconds <= 0,
      isUrgent: remainingSeconds !== null && remainingSeconds > 0 && remainingSeconds <= 300,
    };
  }, [nowMs, session]);

  if (loading) return <LoadingState message="Preparando questões..." />;

  if (error) {
    return (
      <div className="space-y-4">
        <Link
          to="/aluno"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar para Eixos
        </Link>
        <Banner variant="error" message={error} />
      </div>
    );
  }

  if (result) {
    const passingGrade = result.passingGrade ?? 7;
    const backAxisId = result.axisId ?? session?.activity.axisId;
    const isPassingResult = result.attempt.score >= passingGrade;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={backAxisId ? `/aluno/eixos/${backAxisId}` : "/aluno"}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backAxisId ? "Voltar para o eixo" : "Voltar"}
          </Link>
          <span className="text-xs text-slate-500">
            {result.activityTitle ? `${result.activityTitle} · ` : ""}
            Tentativa #{result.attempt.attemptNumber}
          </span>
        </div>

        <section className="animate-chamber-pop relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          {isPassingResult ? <CelebrationBurst /> : null}
          <div className="relative z-10">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Nota oficial (escala 0 a 10 · corte {passingGrade.toFixed(1).replace(".", ",")})
            </p>
            <p
              className={`mt-2 text-4xl font-extrabold ${
                isPassingResult ? "text-emerald-600" : "text-rose-600"
              }`}
            >
              {result.attempt.score.toFixed(2).replace(".", ",")}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {result.correctCount} acerto(s) em {result.totalCount} questão(ões)
            </p>
          </div>
        </section>

        {!result.feedbackVisible ? (
          <Banner
            variant="info"
            title="Gabarito protegido"
            message={
              result.feedbackPolicy === "AFTER_DEADLINE" && result.endsAt
                ? `O gabarito detalhado será liberado após o prazo final em ${new Date(result.endsAt).toLocaleString("pt-BR")}.`
                : "O gabarito desta atividade ainda não está liberado."
            }
          />
        ) : (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Revisão das questões</h2>
            {(result.review ?? []).map((item, idx) => (
              <article
                key={item.questionId}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-slate-500">
                    Questão {idx + 1}
                  </span>
                  {item.isCorrect ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Correta
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Incorreta
                    </span>
                  )}
                </div>

                <div className="mt-3">
                  <MarkdownContent content={item.promptMarkdown} />
                </div>

                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt="Imagem da questão"
                    className="mt-3 max-h-72 rounded-xl border border-slate-200 object-contain"
                  />
                ) : null}

                <div className="mt-4 space-y-2">
                  {item.options.map((opt) => {
                    const isSelected = opt.id === item.selectedOptionId;
                    const isRight = opt.isCorrect;
                    return (
                      <div
                        key={opt.id}
                        className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                          isRight
                            ? "border-emerald-300 bg-emerald-50 font-medium text-emerald-900"
                            : isSelected
                              ? "border-rose-300 bg-rose-50 text-rose-900"
                              : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        {opt.text}
                        {isRight ? " (Correta)" : isSelected ? " (Sua escolha)" : ""}
                      </div>
                    );
                  })}
                </div>

                {item.explanationMarkdown ? (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-sm">
                    <p className="mb-1 text-xs font-bold uppercase text-amber-800">Explicação</p>
                    <MarkdownContent content={item.explanationMarkdown} />
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!session || session.questions.length === 0) {
    return <Banner variant="warning" message="Esta atividade não possui questões disponíveis." />;
  }

  const currentQuestion = session.questions[currentIdx];
  const selectedOptId = answers[currentQuestion.id];
  const isCurrentFlagged = Boolean(reviewFlags[currentQuestion.id]);
  const feedback = immediateFeedback[currentQuestion.id];
  const answeredCount = session.questions.filter((q) => Boolean(answers[q.id])).length;
  const unansweredIndices = session.questions
    .map((q, idx) => (!answers[q.id] ? idx : -1))
    .filter((idx) => idx >= 0);
  const flaggedIndices = session.questions
    .map((q, idx) => (reviewFlags[q.id] ? idx : -1))
    .filter((idx) => idx >= 0);
  const progressPct = Math.round((answeredCount / session.questions.length) * 100);
  const immediateStreak =
    session.activity.feedbackPolicy === "IMMEDIATE"
      ? computeAnswerStreak(
          session.questions.map((q) => q.id),
          immediateFeedback,
        )
      : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            to={`/aluno/eixos/${session.activity.axisId}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Voltar para o eixo
          </Link>
          <h1 className="text-xl font-bold text-slate-900">{session.activity.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {timerInfo ? (
            <span
              aria-label="Tempo decorrido"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700"
            >
              <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {timerInfo.elapsedFormatted}
            </span>
          ) : null}

          {timerInfo?.remainingFormatted !== null && timerInfo?.remainingFormatted !== undefined ? (
            <span
              aria-label="Tempo restante até o prazo"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                timerInfo.isExpired
                  ? "bg-rose-100 text-rose-800"
                  : timerInfo.isUrgent
                    ? "bg-amber-100 text-amber-900"
                    : "bg-sky-50 text-sky-800"
              }`}
            >
              {timerInfo.isExpired ? "Prazo encerrado" : `Restam ${timerInfo.remainingFormatted}`}
            </span>
          ) : null}

          {immediateStreak && immediateStreak.currentStreak >= 2 ? (
            <span
              key={immediateStreak.currentStreak}
              className="animate-chamber-pop inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900"
            >
              <Flame className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              {immediateStreak.currentStreak} seguidas!
            </span>
          ) : null}

          <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800">
            {answeredCount}/{session.questions.length} respondida(s)
          </span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Progresso da atividade"
        aria-valuemin={0}
        aria-valuemax={session.questions.length}
        aria-valuenow={answeredCount}
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            progressPct === 100 ? "bg-emerald-500" : "bg-amber-500"
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {activityClosedByServer ? (
        <Banner
          variant="error"
          title="Prazo encerrado para novas respostas"
          message="O servidor encerrou o recebimento de novas alterações para esta atividade. Clique em Finalizar tentativa para enviar as respostas já salvas."
        />
      ) : timerInfo?.isExpired ? (
        <Banner
          variant="warning"
          title="Prazo encerrado"
          message="O horário limite desta atividade foi atingido. Finalize sua tentativa para enviar as respostas já salvas."
        />
      ) : null}

      {/* Status de salvamento */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs" aria-live="polite">
        <div className="flex items-center gap-2">
          {saveStatus === "saving" ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Salvando resposta...
            </span>
          ) : saveStatus === "saved" ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Resposta salva automaticamente
            </span>
          ) : saveStatus === "error" ? (
            <span className="inline-flex flex-wrap items-center gap-2 font-medium text-rose-700">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {saveError || "Falha ao salvar resposta."}
              {failedSave ? (
                <button
                  type="button"
                  onClick={() => void persistAnswer(failedSave.questionId, failedSave.optionId)}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Tentar novamente
                </button>
              ) : null}
            </span>
          ) : (
            <span className="text-slate-500">Suas respostas são salvas a cada seleção.</span>
          )}
        </div>

        <span className="hidden text-slate-400 sm:inline">
          Atalhos: ←/→ navegar · A–E ou 1–5 responder
        </span>
      </div>

      {/* Mapa numérico das questões */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-3">
        {session.questions.map((q, idx) => {
          const isCurrent = idx === currentIdx;
          const isAnswered = Boolean(answers[q.id]);
          const isFlagged = Boolean(reviewFlags[q.id]);
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => setCurrentIdx(idx)}
              aria-label={`Ir para questão ${idx + 1}${isFlagged ? " (marcada para revisar)" : isAnswered ? " (respondida)" : " (sem resposta)"}`}
              className={`relative h-9 w-9 rounded-lg text-xs font-bold transition ${
                isCurrent
                  ? "bg-slate-900 text-amber-400"
                  : isFlagged
                    ? "border border-amber-400 bg-amber-100 text-amber-900"
                    : isAnswered
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {idx + 1}
              {isFlagged ? (
                <Flag
                  className="absolute -right-1 -top-1 h-3 w-3 fill-amber-500 text-amber-700"
                  aria-hidden="true"
                />
              ) : null}
            </button>
          );
        })}
        {flaggedIndices.length > 0 ? (
          <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-amber-800">
            <Flag className="h-3 w-3 fill-amber-500 text-amber-700" aria-hidden="true" />
            {flaggedIndices.length} marcada(s) para revisar
          </span>
        ) : null}
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Questão {currentIdx + 1} de {session.questions.length}
          </p>
          <button
            type="button"
            onClick={() => handleToggleReviewFlag(currentQuestion.id)}
            aria-pressed={isCurrentFlagged}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              isCurrentFlagged
                ? "border-amber-400 bg-amber-50 text-amber-900"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            <Flag
              className={`h-3.5 w-3.5 ${isCurrentFlagged ? "fill-amber-500 text-amber-700" : ""}`}
              aria-hidden="true"
            />
            {isCurrentFlagged ? "Marcada para revisar" : "Marcar para revisar"}
          </button>
        </div>

        <div className="mt-3">
          <MarkdownContent content={currentQuestion.promptMarkdown} />
        </div>

        {currentQuestion.imageUrl ? (
          <img
            src={currentQuestion.imageUrl}
            alt="Ilustração da questão"
            className="mt-4 max-h-80 rounded-xl border border-slate-200 object-contain"
          />
        ) : null}

        <div className="mt-5 space-y-2.5">
          {currentQuestion.options.map((option, optIdx) => {
            const isSelected = selectedOptId === option.id;
            const letter = OPTION_LETTERS[optIdx];
            return (
              <button
                key={option.id}
                type="button"
                disabled={saveStatus === "saving" || activityClosedByServer}
                onClick={() => handleSelectOption(currentQuestion.id, option.id)}
                className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-75 sm:text-base ${
                  isSelected
                    ? "border-amber-500 bg-amber-50 font-medium text-slate-900"
                    : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                    isSelected
                      ? "border-amber-600 bg-amber-500 text-slate-950"
                      : "border-slate-300 text-slate-500"
                  }`}
                >
                  {letter ?? optIdx + 1}
                </span>
                <span className="flex-1">{option.text}</span>
              </button>
            );
          })}
        </div>

        {feedback ? (
          <div className="mt-5">
            <Banner
              variant={feedback.isCorrect ? "success" : "error"}
              title={feedback.isCorrect ? "Resposta correta!" : "Resposta incorreta"}
              message={
                feedback.explanationMarkdown ? (
                  <MarkdownContent content={feedback.explanationMarkdown} className="mt-1" />
                ) : (
                  <span>Sua resposta foi registrada no modo treino.</span>
                )
              }
            />
          </div>
        ) : null}
      </article>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Anterior
          </button>
          <button
            type="button"
            disabled={currentIdx >= session.questions.length - 1}
            onClick={() => setCurrentIdx((i) => Math.min(session.questions.length - 1, i + 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 disabled:opacity-40"
          >
            Próxima
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          disabled={submitting || saveStatus === "saving"}
          onClick={() => setShowConfirmModal(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          <Send className="h-4 w-4 text-amber-400" aria-hidden="true" />
          {submitting ? "Enviando..." : "Finalizar tentativa"}
        </button>
      </div>

      {/* Modal de resumo e confirmação antes de finalizar */}
      {showConfirmModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="confirm-submit-title" className="text-lg font-bold text-slate-900">
                  Revisão antes de enviar
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Confira seu progresso antes de concluir a tentativa.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setShowConfirmModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-2xl font-extrabold text-emerald-700">{answeredCount}</p>
                <p className="text-[11px] font-semibold uppercase text-emerald-800">Respondidas</p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                <p className="text-2xl font-extrabold text-rose-700">{unansweredIndices.length}</p>
                <p className="text-[11px] font-semibold uppercase text-rose-800">Pendentes</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-2xl font-extrabold text-amber-700">{flaggedIndices.length}</p>
                <p className="text-[11px] font-semibold uppercase text-amber-800">Revisar</p>
              </div>
            </div>

            {saveStatus === "error" && !activityClosedByServer ? (
              <div className="mt-4">
                <Banner
                  variant="error"
                  message="Há uma falha no salvamento da última resposta. Tente salvar novamente antes de enviar."
                />
              </div>
            ) : null}

            {unansweredIndices.length > 0 ? (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Questões sem resposta
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {unansweredIndices.map((idx) => (
                    <button
                      key={`unanswered-${idx}`}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(idx);
                        setShowConfirmModal(false);
                      }}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800 hover:bg-rose-100"
                    >
                      Q{idx + 1}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {flaggedIndices.length > 0 ? (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Marcadas para revisar
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {flaggedIndices.map((idx) => (
                    <button
                      key={`flagged-${idx}`}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(idx);
                        setShowConfirmModal(false);
                      }}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
                    >
                      Q{idx + 1}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmModal(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Voltar à atividade
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSubmit()}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <Send className="h-4 w-4 text-amber-400" aria-hidden="true" />
                {submitting ? "Enviando..." : "Confirmar envio"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

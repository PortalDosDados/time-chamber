import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Flag,
  Flame,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { CelebrationBurst } from "@/components/CelebrationBurst";
import { LoadingState } from "@/components/LoadingState";
import { MarkdownContent } from "@/components/MarkdownContent";
import { useToast } from "@/contexts/ToastContext";
import { computeAnswerStreak } from "@/lib/gamification";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type {
  StudentAnswerReviewResponse,
  StudentCompleteReviewResponse,
  StudentStartReviewResponse,
} from "@/types/domain";

export function StudentReviewPage() {
  const { axisId: paramAxisId } = useParams<{ axisId?: string }>();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const axisId = paramAxisId ?? searchParams.get("axisId") ?? undefined;
  const rawLimit = Number(searchParams.get("limit"));
  const questionLimit = rawLimit === 10 ? 10 : 5;

  const [sessionData, setSessionData] = useState<StudentStartReviewResponse | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [feedbackByQuestion, setFeedbackByQuestion] = useState<
    Record<string, StudentAnswerReviewResponse>
  >({});
  const [summary, setSummary] = useState<StudentCompleteReviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [answering, setAnswering] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [showZeroAnsweredConfirm, setShowZeroAnsweredConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startSession = useCallback(async () => {
    if (!axisId) {
      setError("Eixo de Conhecimento não informado para a revisão guiada.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setSessionData(null);
    setCurrentIdx(0);
    setFeedbackByQuestion({});
    setSummary(null);
    setShowZeroAnsweredConfirm(false);

    try {
      const res = await rpcCall<StudentStartReviewResponse>("student_start_review_session", {
        p_axis_id: axisId,
        p_limit: questionLimit,
      });
      setSessionData(res);
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Não foi possível iniciar a revisão guiada."));
    } finally {
      setLoading(false);
    }
  }, [axisId, questionLimit]);

  useEffect(() => {
    void startSession();
  }, [startSession]);

  const handleSelectOption = async (questionId: string, optionId: string) => {
    if (!sessionData || answering || feedbackByQuestion[questionId]) return;

    setAnswering(true);
    try {
      const res = await rpcCall<StudentAnswerReviewResponse>("student_answer_review_question", {
        p_session_id: sessionData.session.id,
        p_question_id: questionId,
        p_selected_option_id: optionId,
      });
      setFeedbackByQuestion((prev) => ({ ...prev, [questionId]: res }));

      if (res.sessionCompleted && currentIdx >= sessionData.questions.length - 1) {
        // O resumo ficara disponivel ao clicar em "Ver resumo final"
      }
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao registrar resposta."),
      });
    } finally {
      setAnswering(false);
    }
  };

  const completeReviewSession = async () => {
    if (!sessionData || completing) return;

    const lastFeedback = Object.values(feedbackByQuestion).find((f) => f.sessionCompleted);
    if (lastFeedback) {
      setSummary({
        sessionId: sessionData.session.id,
        status: "COMPLETED",
        answeredCount: lastFeedback.answeredCount,
        questionCount: lastFeedback.questionCount,
        correctCount: lastFeedback.correctCount,
        xpEarned: lastFeedback.xpEarned,
      });
      return;
    }

    setCompleting(true);
    try {
      const res = await rpcCall<StudentCompleteReviewResponse>("student_complete_review_session", {
        p_session_id: sessionData.session.id,
      });
      setShowZeroAnsweredConfirm(false);
      setSummary(res);
      if (res.xpEarned > 0) {
        showToast({
          type: "success",
          title: "Revisão concluída!",
          message: `+${res.xpEarned} XP adicionados ao seu progresso.`,
        });
      } else {
        showToast({
          type: "info",
          title: "Revisão encerrada",
          message: "Nenhuma questão foi respondida; nenhum XP foi concedido.",
        });
      }
    } catch (err) {
      showToast({
        type: "error",
        message: formatRpcErrorMessage(err, "Erro ao concluir sessão de revisão."),
      });
    } finally {
      setCompleting(false);
    }
  };

  const handleFinishEarlyOrComplete = () => {
    if (!sessionData || completing) return;
    if (Object.keys(feedbackByQuestion).length === 0) {
      setShowZeroAnsweredConfirm(true);
      return;
    }
    void completeReviewSession();
  };

  if (loading) return <LoadingState message="Montando sua revisão guiada de pontos fracos..." />;

  if (error || !sessionData) {
    return (
      <div className="space-y-4">
        <Link
          to={axisId ? `/aluno/eixos/${axisId}` : "/aluno"}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar para o eixo
        </Link>
        <Banner
          variant="warning"
          message={error ?? "Nenhuma questão disponível para revisão neste eixo."}
        />
      </div>
    );
  }

  if (summary) {
    const accuracy =
      summary.answeredCount > 0
        ? Math.round((summary.correctCount / summary.answeredCount) * 100)
        : 0;
    const summaryStreak = computeAnswerStreak(
      sessionData.questions.map((q) => q.id),
      feedbackByQuestion,
    );

    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="animate-chamber-pop relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          {accuracy >= 50 ? <CelebrationBurst /> : null}
          <div className="relative z-10">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-3 text-2xl font-bold text-slate-900">
              {summary.answeredCount > 0 ? "Revisão Guiada Concluída!" : "Revisão Guiada Encerrada"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {summary.answeredCount > 0
                ? "Essa prática reforça seus pontos críticos sem alterar suas notas oficiais."
                : "Nenhuma questão foi respondida nesta sessão, portanto não houve ganho de XP nem registro no progresso."}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3 text-left sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3.5">
                <p className="text-xs text-slate-500">Acertos</p>
                <p className="text-xl font-bold text-slate-900">
                  {summary.correctCount}/{summary.answeredCount}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3.5">
                <p className="text-xs text-slate-500">Aproveitamento</p>
                <p className="text-xl font-bold text-emerald-700">{accuracy}%</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3.5">
                <p className="text-xs text-amber-800">Melhor combo</p>
                <p className="inline-flex items-center gap-1 text-xl font-bold text-amber-700">
                  <Flame className="h-4 w-4" aria-hidden="true" />
                  {summaryStreak.bestStreak}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3.5">
                <p className="text-xs text-amber-800">XP ganho</p>
                <p className="text-xl font-bold text-amber-700">+{summary.xpEarned} XP</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void startSession()}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <RotateCcw className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Nova revisão
              </button>
              <Link
                to={axisId ? `/aluno/eixos/${axisId}` : "/aluno"}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {axisId ? "Voltar para o eixo" : "Voltar para Meus Eixos"}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const questions = sessionData.questions;
  const currentQuestion = questions[currentIdx];
  const currentFeedback = currentQuestion ? feedbackByQuestion[currentQuestion.id] : undefined;
  const answeredTotal = Object.keys(feedbackByQuestion).length;
  const progressPct = Math.round((answeredTotal / questions.length) * 100);
  const streak = computeAnswerStreak(
    questions.map((q) => q.id),
    feedbackByQuestion,
  );
  const isLastQuestion = currentIdx === questions.length - 1;

  if (!currentQuestion) {
    return <Banner variant="warning" message="Sessão de revisão sem questões carregadas." />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={axisId ? `/aluno/eixos/${axisId}` : "/aluno"}
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Voltar para o eixo
          </Link>
          <h1 className="text-xl font-bold text-slate-900">Revisão Guiada de Pontos Fracos</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {streak.currentStreak >= 2 ? (
            <span
              key={streak.currentStreak}
              className="animate-chamber-pop inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900"
            >
              <Flame className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              {streak.currentStreak} seguidas!
            </span>
          ) : null}
          <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800">
            Questão {currentIdx + 1} de {questions.length}
          </span>
          <button
            type="button"
            disabled={completing}
            onClick={handleFinishEarlyOrComplete}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            Encerrar ({answeredTotal}/{questions.length})
          </button>
        </div>
      </div>

      {answeredTotal === 0 ? (
        <p className="text-xs text-slate-600">
          Responda ao menos 1 questão para ganhar XP e contabilizar esta sessão no seu progresso de
          revisão.
        </p>
      ) : null}

      <div
        role="progressbar"
        aria-label="Progresso da revisão"
        aria-valuemin={0}
        aria-valuemax={questions.length}
        aria-valuenow={answeredTotal}
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            progressPct === 100 ? "bg-emerald-500" : "bg-amber-500"
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        {currentQuestion.topicNames.length > 0 ? (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {currentQuestion.topicNames.map((topicName) => (
              <span
                key={topicName}
                className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"
              >
                {topicName}
              </span>
            ))}
          </div>
        ) : null}

        <MarkdownContent content={currentQuestion.promptMarkdown} />

        {currentQuestion.imageUrl ? (
          <img
            src={currentQuestion.imageUrl}
            alt="Imagem da questão"
            className="mt-4 max-h-80 rounded-xl border border-slate-200 object-contain"
          />
        ) : null}

        <div className="mt-5 space-y-2.5">
          {currentQuestion.options.map((opt) => {
            const isSelected = currentFeedback?.selectedOptionId === opt.id;
            const isCorrectOption = currentFeedback?.correctOptionId === opt.id;

            let optionClasses =
              "border-slate-200 bg-white text-slate-800 hover:border-amber-400 hover:bg-amber-50/40";
            if (currentFeedback) {
              if (isCorrectOption) {
                optionClasses = "border-emerald-400 bg-emerald-50 font-medium text-emerald-950";
              } else if (isSelected && !currentFeedback.isCorrect) {
                optionClasses = "border-rose-300 bg-rose-50 text-rose-950";
              } else {
                optionClasses = "border-slate-200 bg-slate-50 text-slate-500";
              }
            }

            return (
              <button
                key={opt.id}
                type="button"
                disabled={Boolean(currentFeedback) || answering}
                onClick={() => void handleSelectOption(currentQuestion.id, opt.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition disabled:cursor-default ${optionClasses}`}
              >
                <span>{opt.text}</span>
                {currentFeedback && isCorrectOption ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : currentFeedback && isSelected && !currentFeedback.isCorrect ? (
                  <XCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>

        {currentFeedback ? (
          <div className="mt-5 space-y-4">
            <div
              className={`rounded-xl border p-4 text-sm ${
                currentFeedback.isCorrect
                  ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                  : "border-rose-200 bg-rose-50 text-rose-950"
              }`}
            >
              <p className="font-bold">
                {currentFeedback.isCorrect
                  ? "Resposta correta! Excelente reforço."
                  : "Resposta incorreta — veja a explicação abaixo para fixar o conceito."}
              </p>
              {currentFeedback.explanationMarkdown ? (
                <div className="mt-2 border-t border-black/10 pt-2">
                  <MarkdownContent content={currentFeedback.explanationMarkdown} />
                </div>
              ) : null}
            </div>

            <div className="flex justify-end">
              {isLastQuestion ? (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleFinishEarlyOrComplete}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Ver resumo final
                  <ChevronRight className="h-4 w-4 text-amber-400" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCurrentIdx((idx) => Math.min(idx + 1, questions.length - 1))}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Próxima questão
                  <ChevronRight className="h-4 w-4 text-amber-400" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : null}
      </article>

      {showZeroAnsweredConfirm ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-empty-review-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="confirm-empty-review-title" className="text-lg font-bold text-slate-900">
                  Encerrar sem respostas?
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Você ainda não respondeu nenhuma questão. Encerrar agora não concederá XP nem
                  contabilizará esta sessão no seu progresso de revisão.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShowZeroAnsweredConfirm(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={completing}
                onClick={() => setShowZeroAnsweredConfirm(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Continuar revisão
              </button>
              <button
                type="button"
                disabled={completing}
                onClick={() => void completeReviewSession()}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {completing ? "Encerrando..." : "Encerrar mesmo assim"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

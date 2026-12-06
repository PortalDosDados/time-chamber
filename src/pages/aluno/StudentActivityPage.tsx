import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Send, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { LoadingState } from "@/components/LoadingState";
import { MarkdownContent } from "@/components/MarkdownContent";
import { useToast } from "@/contexts/ToastContext";
import { rpcCall } from "@/lib/supabase";
import type {
  ImmediateQuestionFeedback,
  StudentAttemptResultResponse,
  StudentSaveAnswerResponse,
  StudentStartAttemptResponse,
} from "@/types/domain";

export function StudentActivityPage() {
  const { activityId, attemptId } = useParams<{ activityId?: string; attemptId?: string }>();
  const { showToast } = useToast();

  const [session, setSession] = useState<StudentStartAttemptResponse | null>(null);
  const [result, setResult] = useState<StudentAttemptResultResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [immediateFeedback, setImmediateFeedback] = useState<
    Record<string, ImmediateQuestionFeedback>
  >({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savingOption, setSavingOption] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setResult(null);
    setSession(null);
    setCurrentIdx(0);

    if (attemptId) {
      rpcCall<StudentAttemptResultResponse>("student_get_attempt_result", {
        p_attempt_id: attemptId,
      })
        .then(setResult)
        .catch((err) => {
          setError(err instanceof Error ? err.message : "Erro ao carregar resultado.");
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
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : "Não foi possível iniciar a atividade.");
        })
        .finally(() => setLoading(false));
    }
  }, [activityId, attemptId]);

  const handleSelectOption = async (questionId: string, optionId: string) => {
    if (!session || savingOption) return;

    setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
    setSavingOption(true);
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
    } catch (err) {
      showToast({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao salvar resposta.",
      });
    } finally {
      setSavingOption(false);
    }
  };

  const handleSubmitAttempt = async () => {
    if (!session) return;

    const unanswered = session.questions.filter((q) => !answers[q.id]).length;
    if (
      unanswered > 0 &&
      !window.confirm(
        `Ainda há ${unanswered} questão(ões) sem resposta. Deseja finalizar mesmo assim?`,
      )
    ) {
      return;
    }

    setSubmitting(true);
    try {
      const res = await rpcCall<StudentAttemptResultResponse>("student_submit_attempt", {
        p_attempt_id: session.attempt.id,
      });
      setResult(res);
      showToast({
        type: "success",
        title: "Atividade enviada!",
        message: `Nota obtida: ${res.attempt.score.toFixed(2).replace(".", ",")}`,
      });
    } catch (err) {
      showToast({
        type: "error",
        message: err instanceof Error ? err.message : "Erro ao finalizar tentativa.",
      });
    } finally {
      setSubmitting(false);
    }
  };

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
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={session ? `/aluno/eixos/${session.activity.axisId}` : "/aluno"}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Voltar
          </Link>
          <span className="text-xs text-slate-500">Tentativa #{result.attempt.attemptNumber}</span>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Nota oficial (escala 0 a 10)
          </p>
          <p
            className={`mt-2 text-4xl font-extrabold ${
              result.attempt.score >= 7 ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            {result.attempt.score.toFixed(2).replace(".", ",")}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {result.correctCount} acerto(s) em {result.totalCount} questão(ões)
          </p>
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
  const feedback = immediateFeedback[currentQuestion.id];
  const answeredCount = session.questions.filter((q) => Boolean(answers[q.id])).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800">
          {answeredCount}/{session.questions.length} respondida(s)
        </span>
      </div>

      {/* Mapa numérico das questões */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-3">
        {session.questions.map((q, idx) => {
          const isCurrent = idx === currentIdx;
          const isAnswered = Boolean(answers[q.id]);
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => setCurrentIdx(idx)}
              className={`h-9 w-9 rounded-lg text-xs font-bold transition ${
                isCurrent
                  ? "bg-slate-900 text-amber-400"
                  : isAnswered
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Questão {currentIdx + 1} de {session.questions.length}
        </p>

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
          {currentQuestion.options.map((option) => {
            const isSelected = selectedOptId === option.id;
            return (
              <button
                key={option.id}
                type="button"
                disabled={savingOption}
                onClick={() => void handleSelectOption(currentQuestion.id, option.id)}
                className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition sm:text-base ${
                  isSelected
                    ? "border-amber-500 bg-amber-50 font-medium text-slate-900"
                    : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${
                    isSelected ? "border-amber-600 bg-amber-500 text-slate-950" : "border-slate-300"
                  }`}
                >
                  {isSelected ? "●" : ""}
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
          disabled={submitting}
          onClick={() => void handleSubmitAttempt()}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          <Send className="h-4 w-4 text-amber-400" aria-hidden="true" />
          {submitting ? "Enviando..." : "Finalizar tentativa"}
        </button>
      </div>
    </div>
  );
}

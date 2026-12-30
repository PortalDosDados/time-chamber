import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { LoginPage } from "@/pages/LoginPage";
import { StudentActivityPage } from "@/pages/aluno/StudentActivityPage";
import { StudentAxisPage } from "@/pages/aluno/StudentAxisPage";
import { StudentDashboardPage } from "@/pages/aluno/StudentDashboardPage";
import { StudentDiagnosticsPage } from "@/pages/aluno/StudentDiagnosticsPage";
import { StudentLayout } from "@/pages/aluno/StudentLayout";
import { StudentProfilePage } from "@/pages/aluno/StudentProfilePage";
import { StudentReviewPage } from "@/pages/aluno/StudentReviewPage";

const mockRpcCall = vi.fn();

vi.mock("@/lib/supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase")>();
  return {
    ...actual,
    isSupabaseConfigured: true,
    rpcCall: (...args: unknown[]) => mockRpcCall(...args),
  };
});

function renderStudentApp(initialEntries: string[]) {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/aluno"
              element={
                <ProtectedRoute allowedRole="STUDENT">
                  <StudentLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<StudentDashboardPage />} />
              <Route path="eixos/:axisId" element={<StudentAxisPage />} />
              <Route path="eixos/:axisId/revisao" element={<StudentReviewPage />} />
              <Route path="atividades/:activityId" element={<StudentActivityPage />} />
              <Route path="tentativas/:attemptId" element={<StudentActivityPage />} />
              <Route path="desempenho" element={<StudentDiagnosticsPage />} />
              <Route path="perfil" element={<StudentProfilePage />} />
            </Route>
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRole="ADMIN">
                  <div>Painel Admin Restrito</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>,
  );
}

const STUDENT_USER = {
  id: "stu-1",
  username: "ana.clara",
  displayName: "Ana Clara",
  role: "STUDENT" as const,
};

describe("Fluxos E2E do Estudante", () => {
  beforeEach(() => {
    mockRpcCall.mockReset();
    window.localStorage.clear();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("autentica estudante cadastrado pelo admin, permite inscrição livre em Eixo e bloqueia acesso a /admin", async () => {
    let enrolled = false;

    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_login") {
        return { token: "student-token", user: STUDENT_USER };
      }
      if (fnName === "auth_me") {
        return { user: STUDENT_USER };
      }
      if (fnName === "student_enroll_axis") {
        enrolled = true;
        return { ok: true, axisId: "ax-1" };
      }
      if (fnName === "student_get_dashboard") {
        return {
          enrolledAxes: enrolled
            ? [
                {
                  id: "ax-1",
                  code: "LOG-01",
                  name: "Lógica de Programação",
                  description: "Fundamentos de algoritmos.",
                  passingGrade: 7,
                  enrolledAt: "2026-04-01T10:00:00Z",
                  average: 7.5,
                  isPassing: true,
                  totalGradedActivities: 2,
                  completedGradedActivities: 2,
                  pendingCount: 1,
                },
              ]
            : [],
          availableAxes: enrolled
            ? []
            : [
                {
                  id: "ax-1",
                  code: "LOG-01",
                  name: "Lógica de Programação",
                  description: "Fundamentos de algoritmos.",
                  passingGrade: 7,
                  topicCount: 3,
                  activityCount: 2,
                  enrolledCount: 5,
                },
              ],
          pendingActivities: enrolled
            ? [
                {
                  id: "act-practice",
                  axisId: "ax-1",
                  axisName: "Lógica de Programação",
                  title: "Treino 01 — Variáveis",
                  mode: "PRACTICE",
                  endsAt: null,
                  maxAttempts: null,
                },
              ]
            : [],
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    const firstRender = renderStudentApp(["/login"]);

    fireEvent.change(screen.getByLabelText(/Nome de Usuário/i), {
      target: { value: "ana.clara" },
    });
    fireEvent.change(screen.getByLabelText(/PIN de Acesso/i), {
      target: { value: "739104" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Entrar na Sala do Templo/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Meus Eixos de Conhecimento/i })).toBeTruthy();
      expect(screen.getByText("@ana.clara")).toBeTruthy();
      expect(screen.getByText("Explorar Eixos de Conhecimento")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Inscrever-se/i }));

    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith("student_enroll_axis", { p_axis_id: "ax-1" });
      expect(screen.getByText("Média 7,5")).toBeTruthy();
      expect(screen.getByText("Treino 01 — Variáveis")).toBeTruthy();
    });

    firstRender.unmount();

    // Tentar acessar rota restrita do admin deve redirecionar de volta para /aluno
    renderStudentApp(["/admin"]);
    await waitFor(() => {
      expect(screen.queryByText("Painel Admin Restrito")).toBeNull();
      expect(screen.getByRole("heading", { name: /Meus Eixos de Conhecimento/i })).toBeTruthy();
    });
  });

  it("exibe detalhes do Eixo separando Avaliações e Treinos e mostra erro quando não inscrito", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_get_axis_detail") {
        if (params?.p_axis_id === "ax-locked") {
          throw new Error("FORBIDDEN: Inscreva-se neste Eixo de Conhecimento para acessá-lo.");
        }
        return {
          axis: {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica de Programação",
            description: "Algoritmos e lógica.",
            passingGrade: 7,
            average: 8.0,
            isPassing: true,
          },
          activities: [
            {
              id: "act-graded",
              title: "Avaliação 01",
              description: "Prova do eixo",
              mode: "GRADED",
              maxAttempts: 1,
              startsAt: null,
              endsAt: null,
              gradePolicy: "HIGHEST",
              feedbackPolicy: "AFTER_SUBMIT",
              questionCount: 5,
              resolvedGrade: 8.0,
              inProgressAttemptId: null,
              attempts: [
                {
                  id: "att-1",
                  attemptNumber: 1,
                  status: "SUBMITTED",
                  score: 8.0,
                  startedAt: "2026-04-01T10:00:00Z",
                  submittedAt: "2026-04-01T10:20:00Z",
                  canViewReview: true,
                },
              ],
            },
            {
              id: "act-practice",
              title: "Treino de Fixação",
              description: null,
              mode: "PRACTICE",
              maxAttempts: null,
              startsAt: null,
              endsAt: null,
              gradePolicy: "HIGHEST",
              feedbackPolicy: "IMMEDIATE",
              questionCount: 3,
              resolvedGrade: null,
              inProgressAttemptId: null,
              attempts: [],
            },
          ],
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    const first = renderStudentApp(["/aluno/eixos/ax-1"]);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Lógica de Programação" })).toBeTruthy();
      expect(screen.getByText("Avaliação 01")).toBeTruthy();
      expect(screen.getByText("Treino de Fixação")).toBeTruthy();
      expect(screen.getByText("Nota: 8,00")).toBeTruthy();
      expect(screen.getByRole("link", { name: /Ver revisão/i })).toBeTruthy();
    });

    first.unmount();

    renderStudentApp(["/aluno/eixos/ax-locked"]);
    await waitFor(() => {
      expect(screen.getByText(/Inscreva-se neste Eixo de Conhecimento/i)).toBeTruthy();
    });
  });

  it("executa treino com feedback imediato, envia tentativa e exibe nota oficial + revisão", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_start_attempt") {
        return {
          attempt: {
            id: "att-99",
            activityId: "act-practice",
            attemptNumber: 1,
            status: "IN_PROGRESS",
            startedAt: "2026-04-01T11:00:00Z",
          },
          activity: {
            id: "act-practice",
            axisId: "ax-1",
            title: "Treino 01 — Variáveis",
            description: null,
            mode: "PRACTICE",
            feedbackPolicy: "IMMEDIATE",
            endsAt: null,
          },
          questions: [
            {
              id: "q-1",
              type: "MULTIPLE_CHOICE",
              promptMarkdown: "Qual tipo armazena valores lógicos?",
              imageUrl: null,
              options: [
                { id: "opt-a", text: "string" },
                { id: "opt-b", text: "boolean" },
              ],
            },
          ],
          answers: {},
        };
      }
      if (fnName === "student_save_answer") {
        return {
          ok: true,
          questionId: "q-1",
          selectedOptionId: "opt-b",
          feedback: {
            isCorrect: true,
            correctOptionId: "opt-b",
            explanationMarkdown: "O tipo boolean armazena verdadeiro ou falso.",
          },
        };
      }
      if (fnName === "student_submit_attempt") {
        return {
          attempt: {
            id: "att-99",
            activityId: "act-practice",
            attemptNumber: 1,
            status: "SUBMITTED",
            score: 10,
            submittedAt: "2026-04-01T11:05:00Z",
          },
          correctCount: 1,
          totalCount: 1,
          feedbackVisible: true,
          feedbackPolicy: "IMMEDIATE",
          endsAt: null,
          review: [
            {
              questionId: "q-1",
              promptMarkdown: "Qual tipo armazena valores lógicos?",
              imageUrl: null,
              explanationMarkdown: "O tipo boolean armazena verdadeiro ou falso.",
              selectedOptionId: "opt-b",
              isCorrect: true,
              correctOptionId: "opt-b",
              options: [
                { id: "opt-a", text: "string", isCorrect: false },
                { id: "opt-b", text: "boolean", isCorrect: true },
              ],
            },
          ],
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderStudentApp(["/aluno/atividades/act-practice"]);

    await waitFor(() => {
      expect(screen.getByText(/Qual tipo armazena valores lógicos\?/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /boolean/i }));

    await waitFor(() => {
      expect(screen.getByText("Resposta correta!")).toBeTruthy();
      expect(screen.getByText(/O tipo boolean armazena verdadeiro ou falso/i)).toBeTruthy();
      expect(screen.getByText(/Resposta salva automaticamente/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Finalizar tentativa/i }));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.getByText(/Revisão antes de enviar/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Confirmar envio/i }));

    await waitFor(() => {
      expect(screen.getByText("10,00")).toBeTruthy();
      expect(screen.getByText(/1 acerto\(s\) em 1 questão\(ões\)/i)).toBeTruthy();
      expect(screen.getByText("Revisão das questões")).toBeTruthy();
      expect(screen.getByText("boolean (Correta)")).toBeTruthy();
    });
  });

  it("exibe diagnóstico hierárquico com semáforo e permite trocar PIN + logout no perfil", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_get_diagnostics") {
        return {
          axes: [
            {
              id: "ax-1",
              code: "LOG-01",
              name: "Lógica de Programação",
              passingGrade: 7,
            },
          ],
          topics: [
            {
              id: "t-1",
              axisId: "ax-1",
              parentTopicId: null,
              code: "1",
              name: "Algoritmos",
              orderIndex: 1,
            },
            {
              id: "t-1-1",
              axisId: "ax-1",
              parentTopicId: "t-1",
              code: "1.1",
              name: "Laços",
              orderIndex: 2,
            },
          ],
          answers: [
            {
              questionId: "q-1",
              axisId: "ax-1",
              isCorrect: false,
              topicIds: ["t-1-1"],
            },
          ],
        };
      }
      if (fnName === "auth_change_password") return { ok: true };
      if (fnName === "auth_logout") return { ok: true };
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderStudentApp(["/aluno/desempenho"]);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Meu Desempenho/i })).toBeTruthy();
      expect(screen.getByText(/0 de 1 questão\(ões\) correta\(s\)/i)).toBeTruthy();
      expect(screen.getAllByText(/Laços/).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole("link", { name: /Perfil/i })[0]);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Ana Clara" })).toBeTruthy();
      expect(screen.getAllByText("@ana.clara").length).toBeGreaterThan(0);
    });

    const passwordInputs = Array.from(document.querySelectorAll('input[type="password"]'));
    fireEvent.change(passwordInputs[0], { target: { value: "739104" } });
    fireEvent.change(passwordInputs[1], { target: { value: "246810" } });
    fireEvent.change(passwordInputs[2], { target: { value: "246810" } });
    fireEvent.click(screen.getByRole("button", { name: /Atualizar PIN/i }));

    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith("auth_change_password", {
        p_current_pin: "739104",
        p_new_pin: "246810",
      });
      expect(screen.getByText(/PIN atualizado!/i)).toBeTruthy();
    });

    const confirmSpy = vi.spyOn(window, "confirm");
    confirmSpy.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: /Sair da conta/i }));
    expect(mockRpcCall).not.toHaveBeenCalledWith("auth_logout");
    expect(window.localStorage.getItem("sala_do_templo_session_token")).toBe("student-token");

    confirmSpy.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: /Sair da conta/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Entrar na Sala do Templo/i })).toBeTruthy();
      expect(window.localStorage.getItem("sala_do_templo_session_token")).toBeNull();
    });
  });

  it("exibe gamificação no dashboard, trilha/ranking opt-in no eixo e fluxo de Revisão Guiada com feedback imediato", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    let showInRanking = false;

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_get_dashboard") {
        return {
          enrolledAxes: [
            {
              id: "ax-1",
              code: "LOG-01",
              name: "Lógica de Programação",
              description: "Fundamentos.",
              passingGrade: 7,
              enrolledAt: "2026-12-01T10:00:00Z",
              average: 8.5,
              isPassing: true,
              totalGradedActivities: 1,
              completedGradedActivities: 1,
              pendingCount: 0,
              answeredQuestionsCount: 5,
              topicMasteryPct: 80,
            },
          ],
          availableAxes: [],
          pendingActivities: [],
          gamification: {
            totalXp: 240,
            level: 2,
            currentStreak: 3,
            bestStreak: 5,
            studiedToday: true,
            lastStudyAt: "2026-12-06T15:00:00Z",
            completedAttempts: 2,
            completedReviews: 1,
            totalCorrectAnswers: 10,
          },
        };
      }
      if (fnName === "student_get_axis_detail") {
        return {
          axis: {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica de Programação",
            description: "Fundamentos.",
            passingGrade: 7,
            average: 8.5,
            isPassing: true,
          },
          showInRanking,
          weakQuestionsCount: 2,
          topicProgress: [
            {
              topicId: "t-1",
              parentTopicId: null,
              code: "1",
              name: "Algoritmos",
              orderIndex: 1,
              officialTotal: 4,
              officialCorrect: 3,
              officialAccuracyPct: 75,
              reviewTotal: 1,
              reviewCorrect: 1,
            },
          ],
          activities: [],
        };
      }
      if (fnName === "student_get_axis_ranking") {
        return {
          showInRanking,
          weekly: showInRanking
            ? [
                {
                  rank: 1,
                  studentId: "stu-1",
                  displayName: "Ana Clara",
                  isCurrentUser: true,
                  xp: 240,
                  level: 2,
                  currentStreak: 3,
                },
              ]
            : [],
          allTime: [],
        };
      }
      if (fnName === "student_toggle_ranking_opt_in") {
        showInRanking = Boolean(params?.p_opt_in);
        return { ok: true, axisId: "ax-1", showInRanking };
      }
      if (fnName === "student_start_review_session") {
        return {
          session: {
            id: "rev-1",
            axisId: "ax-1",
            status: "IN_PROGRESS",
            questionCount: 1,
            startedAt: "2026-12-06T15:00:00Z",
          },
          questions: [
            {
              id: "q-1",
              type: "TRUE_FALSE",
              promptMarkdown: "Uma constante não pode ser reatribuída.",
              imageUrl: null,
              topicNames: ["Algoritmos"],
              options: [
                { id: "opt-true", text: "Verdadeiro" },
                { id: "opt-false", text: "Falso" },
              ],
            },
          ],
        };
      }
      if (fnName === "student_answer_review_question") {
        return {
          ok: true,
          questionId: "q-1",
          selectedOptionId: "opt-true",
          isCorrect: true,
          correctOptionId: "opt-true",
          explanationMarkdown: "Correto: `const` impede reatribuição.",
          answeredCount: 1,
          questionCount: 1,
          sessionCompleted: true,
          correctCount: 1,
          xpEarned: 28,
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderStudentApp(["/aluno"]);

    await waitFor(() => {
      expect(screen.getByText(/3 dia\(s\)/i)).toBeTruthy();
      expect(screen.getByText(/Nível 2 · Aprendiz/i)).toBeTruthy();
      expect(screen.getByText(/Domínio dos tópicos/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Lógica de Programação"));

    await waitFor(() => {
      expect(screen.getByText(/Trilha de Domínio por Tópico/i)).toBeTruthy();
      expect(screen.getByText(/Revisão: 1\/1/i)).toBeTruthy();
      expect(screen.getByText(/Ranking do Eixo/i)).toBeTruthy();
    });

    const optInCheckbox = screen.getByLabelText(/Participar do ranking deste eixo/i);
    fireEvent.click(optInCheckbox);

    await waitFor(() => {
      expect(screen.getByText(/Ana Clara \(Você\)/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("link", { name: /Revisão rápida \(5 questões\)/i }));

    await waitFor(() => {
      expect(screen.getByText(/Uma constante não pode ser reatribuída\./i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Verdadeiro" }));

    await waitFor(() => {
      expect(screen.getByText(/Resposta correta! Excelente reforço\./i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Ver resumo final/i }));

    await waitFor(() => {
      expect(screen.getByText(/Revisão Guiada Concluída!/i)).toBeTruthy();
      expect(screen.getByText("+28 XP")).toBeTruthy();
    });
  });

  it("suporta marcar para revisar com persistência, atalhos de teclado, retry ao salvar, cronômetro e modal de revisão", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    const startedAt = new Date(Date.now() - 125_000).toISOString();
    const endsAt = new Date(Date.now() + 900_000).toISOString();
    let failFirstSave = true;

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_start_attempt") {
        return {
          attempt: {
            id: "att-ux",
            activityId: "act-ux",
            attemptNumber: 1,
            status: "IN_PROGRESS",
            startedAt,
          },
          activity: {
            id: "act-ux",
            axisId: "ax-1",
            title: "Simulado UX",
            description: null,
            mode: "GRADED",
            feedbackPolicy: "AFTER_SUBMIT",
            endsAt,
          },
          questions: [
            {
              id: "q-1",
              type: "MULTIPLE_CHOICE",
              promptMarkdown: "Primeira questão do simulado",
              imageUrl: null,
              options: [
                { id: "opt-1a", text: "Opção Um A" },
                { id: "opt-1b", text: "Opção Um B" },
              ],
            },
            {
              id: "q-2",
              type: "MULTIPLE_CHOICE",
              promptMarkdown: "Segunda questão do simulado",
              imageUrl: null,
              options: [
                { id: "opt-2a", text: "Opção Dois A" },
                { id: "opt-2b", text: "Opção Dois B" },
              ],
            },
          ],
          answers: {},
        };
      }
      if (fnName === "student_save_answer") {
        if (failFirstSave) {
          failFirstSave = false;
          throw new Error("Instabilidade de rede");
        }
        return {
          ok: true,
          questionId: params?.p_question_id,
          selectedOptionId: params?.p_option_id,
          feedback: null,
        };
      }
      if (fnName === "student_submit_attempt") {
        return {
          attempt: {
            id: "att-ux",
            activityId: "act-ux",
            attemptNumber: 1,
            status: "SUBMITTED",
            score: 10,
            submittedAt: new Date().toISOString(),
          },
          correctCount: 2,
          totalCount: 2,
          feedbackVisible: true,
          feedbackPolicy: "AFTER_SUBMIT",
          endsAt,
          review: [],
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderStudentApp(["/aluno/atividades/act-ux"]);

    await waitFor(() => {
      expect(screen.getByText("Primeira questão do simulado")).toBeTruthy();
      expect(screen.getByLabelText("Tempo decorrido")).toBeTruthy();
      expect(screen.getByLabelText("Tempo restante até o prazo")).toBeTruthy();
    });

    // Garante que os passive effects (listener de keydown) foram commitados antes do atalho.
    await act(async () => {
      await Promise.resolve();
    });

    // Atalho de teclado "b" seleciona a segunda alternativa e força erro na 1ª tentativa de salvar
    fireEvent.keyDown(window, { key: "b" });

    expect(await screen.findByRole("button", { name: /Tentar novamente/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));

    await waitFor(() => {
      expect(screen.getByText(/Resposta salva automaticamente/i)).toBeTruthy();
    });

    // Marcar questão 1 para revisar e confirmar persistência em localStorage
    fireEvent.click(screen.getByRole("button", { name: /Marcar para revisar/i }));
    expect(window.localStorage.getItem("sala_do_templo_review_flags:att-ux")).toBe('{"q-1":true}');
    expect(screen.getByText(/1 marcada\(s\) para revisar/i)).toBeTruthy();

    // Abrir modal de revisão antes de enviar e navegar direto para a questão pendente (Q2)
    fireEvent.click(screen.getByRole("button", { name: /Finalizar tentativa/i }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Q2" }));
    await waitFor(() => {
      expect(screen.getByText("Segunda questão do simulado")).toBeTruthy();
    });

    // Voltar com ArrowLeft e avançar com ArrowRight
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await waitFor(() => {
      expect(screen.getByText("Primeira questão do simulado")).toBeTruthy();
    });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitFor(() => {
      expect(screen.getByText("Segunda questão do simulado")).toBeTruthy();
    });

    // Responder Q2 via atalho numérico "1" e finalizar pelo modal
    fireEvent.keyDown(window, { key: "1" });
    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith("student_save_answer", {
        p_attempt_id: "att-ux",
        p_question_id: "q-2",
        p_option_id: "opt-2a",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Finalizar tentativa/i }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar envio/i }));

    await waitFor(() => {
      expect(screen.getByText("10,00")).toBeTruthy();
      expect(window.localStorage.getItem("sala_do_templo_review_flags:att-ux")).toBeNull();
    });
  });

  it("exibe banner comemorativo de subida de nível/conquista, combo na revisão e nó visual na trilha", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    window.localStorage.setItem(
      `sala_do_templo_gamification_seen:${STUDENT_USER.id}`,
      JSON.stringify({ level: 1, unlockedIds: ["first_step"] }),
    );

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_get_dashboard") {
        return {
          enrolledAxes: [
            {
              id: "ax-1",
              code: "LOG-01",
              name: "Lógica",
              description: null,
              passingGrade: 7,
              enrolledAt: "2026-12-01T00:00:00Z",
              average: 8.5,
              isPassing: true,
              totalGradedActivities: 1,
              completedGradedActivities: 1,
              pendingCount: 0,
              answeredQuestionsCount: 4,
              topicMasteryPct: 80,
            },
          ],
          availableAxes: [],
          pendingActivities: [],
          gamification: {
            totalXp: 240,
            level: 2,
            currentStreak: 3,
            bestStreak: 3,
            studiedToday: true,
            lastStudyAt: "2026-12-06T12:00:00Z",
            completedAttempts: 1,
            completedReviews: 1,
            totalCorrectAnswers: 10,
          },
        };
      }
      if (fnName === "student_get_axis_detail") {
        return {
          axis: {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica",
            description: null,
            passingGrade: 7,
            average: 8.5,
            isPassing: true,
          },
          showInRanking: false,
          weakQuestionsCount: 2,
          topicProgress: [
            {
              topicId: "top-1",
              parentTopicId: null,
              code: "1",
              name: "Variáveis",
              orderIndex: 0,
              officialTotal: 5,
              officialCorrect: 4,
              officialAccuracyPct: 80,
              reviewTotal: 1,
              reviewCorrect: 1,
            },
            {
              topicId: "top-2",
              parentTopicId: "top-1",
              code: "1.1",
              name: "Constantes",
              orderIndex: 1,
              officialTotal: 0,
              officialCorrect: 0,
              officialAccuracyPct: null,
              reviewTotal: 0,
              reviewCorrect: 0,
            },
          ],
          activities: [],
        };
      }
      if (fnName === "student_get_axis_ranking") {
        return { showInRanking: false, weekly: [], allTime: [] };
      }
      if (fnName === "student_start_review_session") {
        return {
          session: {
            id: "rev-combo",
            axisId: "ax-1",
            status: "IN_PROGRESS",
            questionCount: 2,
            startedAt: "2026-12-06T12:00:00Z",
          },
          questions: [
            {
              id: "rq-1",
              type: "TRUE_FALSE",
              promptMarkdown: "Primeira revisão",
              imageUrl: null,
              topicNames: ["Variáveis"],
              options: [{ id: "o-1t", text: "Verdadeiro" }],
            },
            {
              id: "rq-2",
              type: "TRUE_FALSE",
              promptMarkdown: "Segunda revisão",
              imageUrl: null,
              topicNames: ["Variáveis"],
              options: [{ id: "o-2t", text: "Verdadeiro" }],
            },
          ],
        };
      }
      if (fnName === "student_answer_review_question") {
        const isSecond = params?.p_question_id === "rq-2";
        return {
          ok: true,
          questionId: params?.p_question_id,
          selectedOptionId: params?.p_selected_option_id,
          isCorrect: true,
          correctOptionId: params?.p_selected_option_id,
          explanationMarkdown: null,
          answeredCount: isSecond ? 2 : 1,
          questionCount: 2,
          sessionCompleted: isSecond,
          correctCount: isSecond ? 2 : 1,
          xpEarned: isSecond ? 35 : 0,
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderStudentApp(["/aluno"]);

    await waitFor(() => {
      const banner = screen.getByRole("status");
      expect(within(banner).getByText(/Você alcançou o Nível 2 · Aprendiz/i)).toBeTruthy();
      expect(within(banner).getByText(/Ritmo Firme/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Entendi/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Você alcançou o Nível 2/i)).toBeNull();
    });

    fireEvent.click(screen.getByText("Lógica"));
    await waitFor(() => {
      expect(screen.getByLabelText("Tópico dominado")).toBeTruthy();
      expect(screen.getByLabelText("Tópico sem tentativas")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("link", { name: /Revisão rápida/i }));
    await waitFor(() => {
      expect(screen.getByRole("progressbar", { name: /Progresso da revisão/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Verdadeiro" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Próxima questão/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Próxima questão/i }));
    await waitFor(() => {
      expect(screen.getByText("Segunda revisão")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Verdadeiro" }));
    await waitFor(() => {
      expect(screen.getByText(/2 seguidas!/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Ver resumo final/i }));
    await waitFor(() => {
      expect(screen.getByText(/Melhor combo/i)).toBeTruthy();
      expect(screen.getByText("+35 XP")).toBeTruthy();
    });
  });

  it("respeita janela startsAt/endsAt/questionCount, exibe múltiplas revisões e renderiza trilha com 3+ níveis", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();

    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_get_axis_ranking") {
        return { showInRanking: false, weekly: [], allTime: [] };
      }
      if (fnName === "student_get_axis_detail") {
        return {
          axis: {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica de Programação",
            description: null,
            passingGrade: 7,
            average: 7.5,
            isPassing: true,
          },
          showInRanking: false,
          weakQuestionsCount: 0,
          topicProgress: [
            {
              topicId: "t-root",
              parentTopicId: null,
              code: "1",
              name: "Raiz",
              orderIndex: 1,
              officialTotal: 4,
              officialCorrect: 3,
              officialAccuracyPct: 75,
              reviewTotal: 0,
              reviewCorrect: 0,
            },
            {
              topicId: "t-child",
              parentTopicId: "t-root",
              code: "1.1",
              name: "Filho",
              orderIndex: 2,
              officialTotal: 2,
              officialCorrect: 1,
              officialAccuracyPct: 50,
              reviewTotal: 0,
              reviewCorrect: 0,
            },
            {
              topicId: "t-grandchild",
              parentTopicId: "t-child",
              code: "1.1.1",
              name: "Neto",
              orderIndex: 3,
              officialTotal: 1,
              officialCorrect: 1,
              officialAccuracyPct: 100,
              reviewTotal: 0,
              reviewCorrect: 0,
            },
            {
              topicId: "t-great",
              parentTopicId: "t-grandchild",
              code: "1.1.1.1",
              name: "Bisneto",
              orderIndex: 4,
              officialTotal: 1,
              officialCorrect: 0,
              officialAccuracyPct: 0,
              reviewTotal: 0,
              reviewCorrect: 0,
            },
          ],
          activities: [
            {
              id: "act-future",
              title: "Prova Futura",
              description: null,
              mode: "GRADED",
              maxAttempts: 1,
              startsAt: futureIso,
              endsAt: null,
              gradePolicy: "HIGHEST",
              feedbackPolicy: "AFTER_SUBMIT",
              questionCount: 4,
              resolvedGrade: null,
              inProgressAttemptId: null,
              attempts: [],
            },
            {
              id: "act-closed",
              title: "Prova Encerrada",
              description: null,
              mode: "GRADED",
              maxAttempts: 3,
              startsAt: null,
              endsAt: pastIso,
              gradePolicy: "HIGHEST",
              feedbackPolicy: "AFTER_SUBMIT",
              questionCount: 4,
              resolvedGrade: 7.5,
              inProgressAttemptId: null,
              attempts: [
                {
                  id: "att-2",
                  attemptNumber: 2,
                  status: "SUBMITTED",
                  score: 7.5,
                  startedAt: pastIso,
                  submittedAt: pastIso,
                  canViewReview: true,
                },
                {
                  id: "att-1",
                  attemptNumber: 1,
                  status: "SUBMITTED",
                  score: 6.0,
                  startedAt: pastIso,
                  submittedAt: pastIso,
                  canViewReview: true,
                },
              ],
            },
            {
              id: "act-empty",
              title: "Lista Vazia",
              description: null,
              mode: "PRACTICE",
              maxAttempts: null,
              startsAt: null,
              endsAt: null,
              gradePolicy: "HIGHEST",
              feedbackPolicy: "IMMEDIATE",
              questionCount: 0,
              resolvedGrade: null,
              inProgressAttemptId: null,
              attempts: [],
            },
          ],
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderStudentApp(["/aluno/eixos/ax-1"]);

    await waitFor(() => {
      expect(screen.getByText("Ainda não aberta")).toBeTruthy();
      expect(screen.getByText("Prazo encerrado")).toBeTruthy();
      expect(screen.getByText("Em preparação")).toBeTruthy();
      expect(screen.queryByRole("link", { name: /^Iniciar$/i })).toBeNull();
      expect(screen.getByRole("link", { name: "Ver revisão #2" })).toBeTruthy();
      expect(screen.getByRole("link", { name: "Ver revisão #1" })).toBeTruthy();
    });

    const trailText =
      screen.getByText(/Trilha de Domínio por Tópico/i).closest("section")?.textContent ?? "";
    expect(trailText.indexOf("1 — Raiz")).toBeGreaterThan(-1);
    expect(trailText.indexOf("1.1 — Filho")).toBeGreaterThan(trailText.indexOf("1 — Raiz"));
    expect(trailText.indexOf("1.1.1 — Neto")).toBeGreaterThan(trailText.indexOf("1.1 — Filho"));
    expect(trailText.indexOf("1.1.1.1 — Bisneto")).toBeGreaterThan(
      trailText.indexOf("1.1.1 — Neto"),
    );
  });

  it("restaura immediateFeedback ao retomar, trata ACTIVITY_CLOSED mantendo finalizar ativo e usa passingGrade real no resultado", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");

    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_start_attempt") {
        return {
          attempt: {
            id: "att-resume",
            activityId: "act-resume",
            attemptNumber: 1,
            status: "IN_PROGRESS",
            startedAt: new Date(Date.now() - 30_000).toISOString(),
          },
          activity: {
            id: "act-resume",
            axisId: "ax-1",
            title: "Treino Retomado",
            description: null,
            mode: "PRACTICE",
            feedbackPolicy: "IMMEDIATE",
            endsAt: null,
          },
          questions: [
            {
              id: "q-1",
              type: "TRUE_FALSE",
              promptMarkdown: "Questão já respondida",
              imageUrl: null,
              options: [
                { id: "o-1a", text: "Verdadeiro" },
                { id: "o-1b", text: "Falso" },
              ],
            },
            {
              id: "q-2",
              type: "TRUE_FALSE",
              promptMarkdown: "Questão aberta",
              imageUrl: null,
              options: [
                { id: "o-2a", text: "Verdadeiro" },
                { id: "o-2b", text: "Falso" },
              ],
            },
          ],
          answers: { "q-1": "o-1a" },
          immediateFeedback: {
            "q-1": {
              isCorrect: true,
              correctOptionId: "o-1a",
              explanationMarkdown: "Explicação restaurada da Q1.",
            },
          },
        };
      }
      if (fnName === "student_save_answer") {
        throw new Error("ACTIVITY_CLOSED: O prazo desta atividade já foi encerrado.");
      }
      if (fnName === "student_get_attempt_result") {
        return {
          attempt: {
            id: "att-custom",
            activityId: "act-custom",
            attemptNumber: 2,
            status: "SUBMITTED",
            score: 7.5,
            submittedAt: "2026-12-06T12:00:00Z",
          },
          axisId: "ax-custom",
          activityTitle: "Avaliação com Corte 8",
          passingGrade: 8,
          correctCount: 3,
          totalCount: 4,
          feedbackVisible: false,
          feedbackPolicy: "AFTER_DEADLINE",
          endsAt: "2026-12-31T23:59:00Z",
          review: null,
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    const first = renderStudentApp(["/aluno/atividades/act-resume"]);

    await waitFor(() => {
      expect(screen.getByText("Resposta correta!")).toBeTruthy();
      expect(screen.getByText("Explicação restaurada da Q1.")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Próxima/i }));
    await waitFor(() => {
      expect(screen.getByText("Questão aberta")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Verdadeiro/i }));

    await waitFor(() => {
      expect(screen.getByText("Prazo encerrado para novas respostas")).toBeTruthy();
      expect(
        (screen.getByRole("button", { name: /Verdadeiro/i }) as HTMLButtonElement).disabled,
      ).toBe(true);
      expect(
        (screen.getByRole("button", { name: /Finalizar tentativa/i }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    first.unmount();

    renderStudentApp(["/aluno/tentativas/att-custom"]);
    await waitFor(() => {
      expect(screen.getByText(/Avaliação com Corte 8/i)).toBeTruthy();
      expect(screen.getByText(/corte 8,0/i)).toBeTruthy();
      const scoreEl = screen.getByText("7,50");
      expect(scoreEl.className).toContain("text-rose-600");
      const backLink = screen.getByRole("link", { name: /Voltar para o eixo/i });
      expect(backLink.getAttribute("href")).toBe("/aluno/eixos/ax-custom");
    });
  });

  it("limpa erro ao trocar eixo no diagnóstico, oferece atalho de revisão e avisa ao encerrar revisão com 0 respostas", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "student-token");

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: STUDENT_USER };
      if (fnName === "student_get_diagnostics") {
        if (params?.p_axis_id === "ax-2") {
          throw new Error("Erro simulado ao filtrar eixo 2.");
        }
        return {
          axes: [
            { id: "ax-1", code: "LOG-01", name: "Lógica", passingGrade: 7 },
            { id: "ax-2", code: "RED-01", name: "Redes", passingGrade: 7 },
          ],
          topics: [
            {
              id: "t-1",
              axisId: "ax-1",
              parentTopicId: null,
              code: "1",
              name: "Ponteiros",
              orderIndex: 1,
            },
          ],
          answers: [
            {
              questionId: "q-1",
              axisId: "ax-1",
              isCorrect: false,
              topicIds: ["t-1"],
            },
          ],
        };
      }
      if (fnName === "student_start_review_session") {
        return {
          session: {
            id: "rev-zero",
            axisId: "ax-1",
            status: "IN_PROGRESS",
            questionCount: 2,
            startedAt: "2026-12-06T12:00:00Z",
          },
          questions: [
            {
              id: "rq-1",
              type: "TRUE_FALSE",
              promptMarkdown: "Questão de revisão 1",
              imageUrl: null,
              topicNames: ["Ponteiros"],
              options: [
                { id: "o-1", text: "Verdadeiro" },
                { id: "o-2", text: "Falso" },
              ],
            },
          ],
        };
      }
      if (fnName === "student_complete_review_session") {
        return {
          sessionId: "rev-zero",
          status: "COMPLETED",
          answeredCount: 0,
          questionCount: 2,
          correctCount: 0,
          xpEarned: 0,
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderStudentApp(["/aluno/desempenho"]);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Iniciar Revisão Guiada/i })).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Filtrar diagnóstico por eixo/i), {
      target: { value: "ax-2" },
    });

    await waitFor(() => {
      expect(screen.getByText(/Erro simulado ao filtrar eixo 2\./i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Filtrar diagnóstico por eixo/i), {
      target: { value: "ax-1" },
    });

    await waitFor(() => {
      expect(screen.queryByText(/Erro simulado ao filtrar eixo 2\./i)).toBeNull();
      expect(
        screen.getByRole("link", { name: /Iniciar Revisão Guiada/i }).getAttribute("href"),
      ).toBe("/aluno/eixos/ax-1/revisao?limit=5");
    });

    fireEvent.click(screen.getByRole("link", { name: /Iniciar Revisão Guiada/i }));

    await waitFor(() => {
      expect(screen.getByText("Questão de revisão 1")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Encerrar \(0\/1\)/i }));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.getByText(/Encerrar sem respostas\?/i)).toBeTruthy();
      expect(screen.getByText(/não concederá XP/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Encerrar mesmo assim/i }));

    await waitFor(() => {
      expect(screen.getByText(/Revisão Guiada Encerrada/i)).toBeTruthy();
      expect(screen.getByText("+0 XP")).toBeTruthy();
    });
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("permite auto-cadastro, inscrição livre em Eixo publicado e bloqueia acesso a /admin", async () => {
    let enrolled = false;

    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_register") {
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

    fireEvent.click(screen.getByRole("tab", { name: /Criar Conta/i }));
    fireEvent.change(screen.getByLabelText(/Nome ou Apelido/i), {
      target: { value: "Ana Clara" },
    });
    fireEvent.change(screen.getByLabelText(/Nome de Usuário/i), {
      target: { value: "ana.clara" },
    });
    fireEvent.change(screen.getByLabelText(/^Escolha um PIN$/i), {
      target: { value: "739104" },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar PIN/i), {
      target: { value: "739104" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Criar conta e entrar/i }));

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

    fireEvent.click(screen.getByRole("button", { name: "boolean" }));

    await waitFor(() => {
      expect(screen.getByText("Resposta correta!")).toBeTruthy();
      expect(screen.getByText(/O tipo boolean armazena verdadeiro ou falso/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Finalizar tentativa/i }));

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

    fireEvent.click(screen.getByRole("button", { name: /Sair da conta/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Entrar na Sala do Templo/i })).toBeTruthy();
      expect(window.localStorage.getItem("sala_do_templo_session_token")).toBeNull();
    });
  });
});

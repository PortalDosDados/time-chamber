import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { LoginPage } from "@/pages/LoginPage";
import { AdminActivitiesPage } from "@/pages/admin/AdminActivitiesPage";
import { AdminAxesPage } from "@/pages/admin/AdminAxesPage";
import { AdminAxisDetailPage } from "@/pages/admin/AdminAxisDetailPage";
import { AdminDashboardPage } from "@/pages/admin/AdminDashboardPage";
import { AdminLayout } from "@/pages/admin/AdminLayout";
import { AdminQuestionsPage } from "@/pages/admin/AdminQuestionsPage";
import { AdminReportsPage } from "@/pages/admin/AdminReportsPage";
import { AdminStudentsPage } from "@/pages/admin/AdminStudentsPage";

const { mockRpcCall, mockToFile, mockWriteXlsxFile } = vi.hoisted(() => {
  const toFile = vi.fn().mockResolvedValue(undefined);
  return {
    mockRpcCall: vi.fn(),
    mockToFile: toFile,
    mockWriteXlsxFile: vi.fn((rows?: unknown, options?: unknown) => {
      void rows;
      void options;
      return { toFile };
    }),
  };
});

vi.mock("@/lib/supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase")>();
  return {
    ...actual,
    isSupabaseConfigured: true,
    rpcCall: (...args: unknown[]) => mockRpcCall(...args),
  };
});

vi.mock("write-excel-file/browser", () => ({
  default: (rows: unknown, options: unknown) => mockWriteXlsxFile(rows, options),
}));

function renderAdminApp(initialEntries: string[]) {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRole="ADMIN">
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route path="eixos" element={<AdminAxesPage />} />
              <Route path="eixos/:axisId" element={<AdminAxisDetailPage />} />
              <Route path="alunos" element={<AdminStudentsPage />} />
              <Route path="questoes" element={<AdminQuestionsPage />} />
              <Route path="atividades" element={<AdminActivitiesPage />} />
              <Route path="relatorios" element={<AdminReportsPage />} />
            </Route>
            <Route path="/aluno" element={<div>Portal Estudante</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>,
  );
}

const ADMIN_USER = {
  id: "adm-1",
  username: "admin",
  displayName: "Administrador",
  role: "ADMIN" as const,
};

describe("Fluxos E2E do Administrador", () => {
  beforeEach(() => {
    mockRpcCall.mockReset();
    mockToFile.mockClear();
    mockWriteXlsxFile.mockClear();
    window.localStorage.clear();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("realiza login de administrador, valida dashboard e altera o próprio PIN", async () => {
    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_login") {
        return { token: "admin-token", user: ADMIN_USER };
      }
      if (fnName === "admin_get_dashboard") {
        return {
          counts: {
            axes: 2,
            topics: 5,
            students: 12,
            questions: 18,
            publishedActivities: 4,
            submittedAttempts: 9,
          },
          criticalTopics: [
            {
              topicId: "t-1",
              topicCode: "1.2",
              topicName: "Laços de Repetição",
              axisId: "ax-1",
              axisName: "Lógica de Programação",
              totalAnswers: 10,
              correctAnswers: 4,
              accuracyPct: 40,
            },
          ],
        };
      }
      if (fnName === "auth_change_password") {
        return { ok: true };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderAdminApp(["/login"]);

    fireEvent.change(screen.getByLabelText(/Nome de Usuário/i), {
      target: { value: "admin" },
    });
    fireEvent.change(screen.getByLabelText(/PIN de Acesso/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Entrar na Sala do Templo/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Visão Geral/i })).toBeTruthy();
      expect(screen.getByText(/Laços de Repetição/)).toBeTruthy();
      expect(screen.getByText("40%")).toBeTruthy();
    });

    fireEvent.click(screen.getAllByRole("button", { name: /Trocar Senha/i })[0]);
    const passwordInputs = Array.from(document.querySelectorAll('input[type="password"]'));
    fireEvent.change(passwordInputs[0], { target: { value: "123456" } });
    fireEvent.change(passwordInputs[1], { target: { value: "654321" } });
    fireEvent.change(passwordInputs[2], { target: { value: "654321" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar PIN/i }));

    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith("auth_change_password", {
        p_current_pin: "123456",
        p_new_pin: "654321",
      });
      expect(screen.getByText(/PIN atualizado/i)).toBeTruthy();
    });
  });

  it("cadastra Eixo de Conhecimento e adiciona tópicos hierárquicos", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "admin-token");
    let axesList: Array<Record<string, unknown>> = [];
    const topicsList: Array<Record<string, unknown>> = [];

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: ADMIN_USER };
      if (fnName === "admin_list_axes") return axesList;
      if (fnName === "admin_upsert_axis") {
        axesList = [
          {
            id: "ax-1",
            code: params?.p_code ?? null,
            name: params?.p_name ?? "Eixo",
            description: params?.p_description ?? null,
            passingGrade: params?.p_passing_grade ?? 7,
            published: params?.p_published ?? true,
            topicCount: 0,
            questionCount: 0,
            activityCount: 0,
            enrolledCount: 0,
          },
        ];
        return axesList[0];
      }
      if (fnName === "admin_get_axis_detail") {
        return {
          axis: axesList[0] ?? {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica de Programação",
            description: "Algoritmos",
            passingGrade: 7,
            published: true,
          },
          topics: topicsList,
          students: [],
        };
      }
      if (fnName === "admin_upsert_topic") {
        const created = {
          id: `t-${topicsList.length + 1}`,
          axisId: "ax-1",
          parentTopicId: params?.p_parent_topic_id ?? null,
          code: params?.p_code ?? null,
          name: params?.p_name ?? "",
          orderIndex: params?.p_order_index ?? 1,
        };
        topicsList.push(created);
        return created;
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderAdminApp(["/admin/eixos"]);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Eixos de Conhecimento/i })).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText(/LOG-01/i), { target: { value: "LOG-01" } });
    fireEvent.change(screen.getByPlaceholderText(/Lógica de Programação/i), {
      target: { value: "Lógica de Programação" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Cadastrar eixo/i }));

    await waitFor(() => {
      expect(screen.getByText("Lógica de Programação")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("link", { name: /Gerenciar Tópicos e Inscritos/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Árvore Hierárquica de Tópicos/i })).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText(/Cód\. \(1\.1\)/i), { target: { value: "1" } });
    fireEvent.change(screen.getByPlaceholderText(/Nome do tópico/i), {
      target: { value: "Variáveis" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Incluir/i }));

    await waitFor(() => {
      expect(screen.getByText("Variáveis")).toBeTruthy();
    });
  });

  it("cadastra novo estudante pelo painel, exibe credenciais e redefine PIN", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "admin-token");
    let created = false;
    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: ADMIN_USER };
      if (fnName === "admin_list_students") {
        return created
          ? [
              {
                id: "stu-1",
                username: "ana.clara",
                displayName: "Ana Clara",
                active: true,
                createdAt: "2026-04-01T10:00:00Z",
                axes: [{ id: "ax-1", code: "LOG-01", name: "Lógica de Programação" }],
                engagement: {
                  totalXp: 320,
                  level: 2,
                  currentStreak: 4,
                  bestStreak: 6,
                  studiedToday: true,
                  lastStudyAt: "2026-12-06T12:00:00Z",
                  completedAttempts: 3,
                  completedReviews: 2,
                  totalCorrectAnswers: 15,
                },
              },
            ]
          : [];
      }
      if (fnName === "admin_create_student") {
        created = true;
        return {
          id: "stu-1",
          username: String(params?.p_username ?? "ana.clara"),
          displayName: String(params?.p_display_name ?? "Ana Clara"),
          tempPin: String(params?.p_pin ?? "482910"),
        };
      }
      if (fnName === "admin_reset_student_pin") {
        return {
          id: "stu-1",
          username: "ana.clara",
          displayName: "Ana Clara",
          tempPin: "839201",
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderAdminApp(["/admin/alunos"]);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Novo Estudante/i })).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Nome ou Apelido/i), {
      target: { value: "Ana Clara" },
    });
    fireEvent.change(screen.getByLabelText(/Nome de Usuário/i), {
      target: { value: "ana.clara" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Cadastrar estudante/i }));

    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith("admin_create_student", {
        p_username: "ana.clara",
        p_display_name: "Ana Clara",
        p_pin: null,
      });
      expect(screen.getByText(/Usuário: @ana\.clara \| PIN: 482910/i)).toBeTruthy();
      expect(screen.getByText("Lógica de Programação")).toBeTruthy();
      expect(screen.getByText(/Nv\. 2 · 320 XP/i)).toBeTruthy();
      expect(screen.getByText(/2 rev\./i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Reset PIN/i }));

    await waitFor(() => {
      expect(screen.getByText(/Usuário: @ana\.clara \| PIN: 839201/i)).toBeTruthy();
    });
  });

  it("cadastra estudantes em lote, exibe tabela de credenciais, filtra questões e sorteia na atividade", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "admin-token");

    const axes = [
      {
        id: "ax-1",
        code: "LOG-01",
        name: "Lógica de Programação",
        description: null,
        passingGrade: 7,
        published: true,
      },
    ];
    const topics = [
      {
        id: "t-1",
        axisId: "ax-1",
        parentTopicId: null,
        code: "1",
        name: "Algoritmos",
        orderIndex: 1,
      },
      {
        id: "t-2",
        axisId: "ax-1",
        parentTopicId: null,
        code: "2",
        name: "Estruturas",
        orderIndex: 2,
      },
    ];
    const questions = [
      {
        id: "q-1",
        axisId: "ax-1",
        type: "MULTIPLE_CHOICE" as const,
        promptMarkdown: "Questão de Algoritmos sobre laços?",
        imageUrl: null,
        explanationMarkdown: null,
        createdAt: "2026-04-01T10:00:00Z",
        topicIds: ["t-1"],
        options: [
          { id: "o-1", text: "A", isCorrect: true, orderIndex: 1 },
          { id: "o-2", text: "B", isCorrect: false, orderIndex: 2 },
        ],
      },
      {
        id: "q-2",
        axisId: "ax-1",
        type: "TRUE_FALSE" as const,
        promptMarkdown: "Questão de Estruturas sobre pilhas?",
        imageUrl: null,
        explanationMarkdown: null,
        createdAt: "2026-04-01T10:00:00Z",
        topicIds: ["t-2"],
        options: [
          { id: "o-3", text: "Verdadeiro", isCorrect: true, orderIndex: 1 },
          { id: "o-4", text: "Falso", isCorrect: false, orderIndex: 2 },
        ],
      },
    ];

    mockRpcCall.mockImplementation(async (fnName: string) => {
      if (fnName === "auth_me") return { user: ADMIN_USER };
      if (fnName === "admin_list_students") return [];
      if (fnName === "admin_create_students_batch") {
        return {
          created: [
            { id: "stu-b1", username: "carlos.edu", displayName: "Carlos Edu", tempPin: "551122" },
            { id: "stu-b2", username: "julia.m", displayName: "Julia M", tempPin: "778899" },
          ],
          errors: [],
        };
      }
      if (fnName === "admin_list_axes") return axes;
      if (fnName === "admin_get_axis_detail") return { axis: axes[0], topics, students: [] };
      if (fnName === "admin_list_questions") return [...questions];
      if (fnName === "admin_list_activities") return [];
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderAdminApp(["/admin/alunos"]);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Cadastrar em lote/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Cadastrar em lote/i }));
    fireEvent.change(screen.getByPlaceholderText(/Bruno Lima/i), {
      target: { value: "Carlos Edu\nJulia M;julia.m" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gerar contas em lote/i }));

    await waitFor(() => {
      expect(screen.getByText(/Credenciais geradas em lote \(2\)/i)).toBeTruthy();
      expect(screen.getByText("@carlos.edu")).toBeTruthy();
      expect(screen.getByText("551122")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("link", { name: /Banco de Questões/i }));

    await waitFor(() => {
      expect(screen.getByText(/Exibindo 2 de 2 questão\(ões\)/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Filtrar questões por tópico/i), {
      target: { value: "t-2" },
    });

    await waitFor(() => {
      expect(screen.getByText(/Exibindo 1 de 2 questão\(ões\)/i)).toBeTruthy();
      expect(screen.getByText(/Questão de Estruturas sobre pilhas\?/i)).toBeTruthy();
    });

    fireEvent.click(
      within(screen.getByRole("navigation")).getByRole("link", { name: /^Atividades$/i }),
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Sortear questões/i })).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Quantidade para sorteio/i), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sortear questões/i }));

    await waitFor(() => {
      expect(screen.getByText(/Questões da atividade \(1 selecionada\(s\)\)/i)).toBeTruthy();
    });
  });

  it("cadastra questões, cria atividade e exporta boletim por Eixo de Conhecimento", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "admin-token");

    const axes = [
      {
        id: "ax-1",
        code: "LOG-01",
        name: "Lógica de Programação",
        description: null,
        passingGrade: 7,
        published: true,
      },
    ];
    const topics = [
      {
        id: "t-1",
        axisId: "ax-1",
        parentTopicId: null,
        code: "1",
        name: "Algoritmos",
        orderIndex: 1,
      },
    ];
    const questions = [
      {
        id: "q-1",
        axisId: "ax-1",
        type: "MULTIPLE_CHOICE" as const,
        promptMarkdown: "Quanto é `2 + 2`?",
        imageUrl: null,
        explanationMarkdown: "Soma simples.",
        createdAt: "2026-04-01T10:00:00Z",
        topicIds: ["t-1"],
        options: [
          { id: "o-1", text: "3", isCorrect: false, orderIndex: 1 },
          { id: "o-2", text: "4", isCorrect: true, orderIndex: 2 },
        ],
      },
    ];
    let activities: Array<Record<string, unknown>> = [];

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: ADMIN_USER };
      if (fnName === "admin_list_axes") return axes;
      if (fnName === "admin_get_axis_detail") return { axis: axes[0], topics, students: [] };
      if (fnName === "admin_list_questions") return [...questions];
      if (fnName === "admin_import_questions_batch") return { importedCount: 1 };
      if (fnName === "admin_list_activities") return [...activities];
      if (fnName === "admin_upsert_activity") {
        const payload = (params?.p_payload ?? {}) as Record<string, unknown>;
        activities = [
          {
            id: "act-1",
            axisId: "ax-1",
            title: String(payload.title ?? "Avaliação 01"),
            description: null,
            mode: "GRADED",
            maxAttempts: 1,
            startsAt: null,
            endsAt: null,
            gradePolicy: "HIGHEST",
            feedbackPolicy: "AFTER_SUBMIT",
            shuffleQuestions: true,
            shuffleOptions: true,
            published: true,
            createdAt: "2026-04-01T10:00:00Z",
            questionIds: ["q-1"],
            attemptCount: 0,
          },
        ];
        return { id: "act-1" };
      }
      if (fnName === "admin_get_reports") {
        return {
          axis: { id: "ax-1", code: "LOG-01", name: "Lógica de Programação", passingGrade: 7 },
          gradedActivities: [{ id: "act-1", title: "Avaliação 01", gradePolicy: "HIGHEST" }],
          students: [
            {
              studentId: "stu-1",
              username: "ana.clara",
              displayName: "Ana Clara",
              grades: { "act-1": 8.5 },
              average: 8.5,
              axisXp: 180,
              currentStreak: 4,
              completedReviews: 2,
              isPassing: true,
            },
          ],
          topics,
          answers: [
            {
              studentId: "stu-1",
              questionId: "q-1",
              axisId: "ax-1",
              isCorrect: true,
              topicIds: ["t-1"],
            },
          ],
        };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderAdminApp(["/admin/atividades"]);

    await waitFor(() => {
      expect(screen.getByText(/Quanto é `2 \+ 2`\?/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText(/Avaliação 01/i), {
      target: { value: "Avaliação 01" },
    });
    const questionCheckbox = screen
      .getByText(/Quanto é `2 \+ 2`\?/i)
      .closest("label")
      ?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(questionCheckbox);
    fireEvent.click(screen.getByRole("button", { name: /Criar atividade/i }));

    await waitFor(() => {
      expect(screen.getByText("Avaliação 01")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("link", { name: /Boletins e Diagnóstico/i }));

    await waitFor(() => {
      expect(screen.getByText("@ana.clara")).toBeTruthy();
      expect(screen.getByText("Aprovado")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Exportar Excel/i }));
    expect(mockWriteXlsxFile).toHaveBeenCalledTimes(1);
    expect(mockToFile).toHaveBeenCalledWith("boletim-sala-do-templo.xlsx");
  });

  it("permite duplicar e exportar questões e filtrar, alternar publicação e duplicar atividades", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "admin-token");
    const createObjectUrlMock = vi.fn().mockReturnValue("blob:mock-download");
    const revokeObjectUrlMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectUrlMock,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectUrlMock,
      configurable: true,
      writable: true,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const axes = [
      {
        id: "ax-1",
        code: "LOG-01",
        name: "Lógica de Programação",
        description: null,
        passingGrade: 7,
        topicCount: 1,
        questionCount: 1,
        activityCount: 2,
        enrolledCount: 2,
      },
    ];
    const topics = [
      {
        id: "t-1",
        axisId: "ax-1",
        parentTopicId: null,
        code: "1.1",
        name: "Algoritmos",
        orderIndex: 1,
      },
    ];
    const questions: Array<{
      id: string;
      axisId: string;
      type: "MULTIPLE_CHOICE" | "TRUE_FALSE";
      promptMarkdown: string;
      imageUrl: string | null;
      explanationMarkdown: string;
      topicIds: string[];
      options: Array<{ id: string; text: string; isCorrect: boolean; orderIndex: number }>;
    }> = [
      {
        id: "q-1",
        axisId: "ax-1",
        type: "TRUE_FALSE",
        promptMarkdown: "Um algoritmo precisa ser finito.",
        imageUrl: null,
        explanationMarkdown: "Finitude é essencial.",
        topicIds: ["t-1"],
        options: [
          { id: "o-1", text: "Verdadeiro", isCorrect: true, orderIndex: 1 },
          { id: "o-2", text: "Falso", isCorrect: false, orderIndex: 2 },
        ],
      },
    ];
    const activities = [
      {
        id: "act-1",
        axisId: "ax-1",
        title: "Treino de Variáveis",
        description: "Revisão básica",
        mode: "PRACTICE" as const,
        maxAttempts: null,
        startsAt: null,
        endsAt: null,
        gradePolicy: "HIGHEST" as const,
        feedbackPolicy: "IMMEDIATE" as const,
        shuffleQuestions: true,
        shuffleOptions: true,
        published: true,
        questionIds: ["q-1"],
        attemptCount: 3,
      },
      {
        id: "act-2",
        axisId: "ax-1",
        title: "Prova Final de Lógica",
        description: "Avaliação do módulo",
        mode: "GRADED" as const,
        maxAttempts: 1,
        startsAt: null,
        endsAt: null,
        gradePolicy: "HIGHEST" as const,
        feedbackPolicy: "AFTER_SUBMIT" as const,
        shuffleQuestions: true,
        shuffleOptions: true,
        published: false,
        questionIds: ["q-1"],
        attemptCount: 0,
      },
    ];

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: ADMIN_USER };
      if (fnName === "admin_list_axes") return axes;
      if (fnName === "admin_get_axis_detail") return { axis: axes[0], topics };
      if (fnName === "admin_list_questions") return [...questions];
      if (fnName === "admin_upsert_question") {
        const p = params?.p_payload as {
          type: "MULTIPLE_CHOICE" | "TRUE_FALSE";
          promptMarkdown: string;
          explanationMarkdown: string | null;
          topicIds: string[];
          options: { text: string; isCorrect: boolean; orderIndex: number }[];
        };
        questions.push({
          id: `q-${questions.length + 1}`,
          axisId: "ax-1",
          type: p.type,
          promptMarkdown: p.promptMarkdown,
          imageUrl: null,
          explanationMarkdown: p.explanationMarkdown ?? "",
          topicIds: p.topicIds,
          options: p.options.map((opt, idx) => ({
            id: `o-new-${idx}`,
            text: opt.text,
            isCorrect: opt.isCorrect,
            orderIndex: opt.orderIndex,
          })),
        });
        return { id: `q-${questions.length}` };
      }
      if (fnName === "admin_list_activities") return [...activities];
      if (fnName === "admin_upsert_activity") {
        const p = params?.p_payload as (typeof activities)[number] & { id: string | null };
        if (p.id) {
          const idx = activities.findIndex((a) => a.id === p.id);
          if (idx >= 0) {
            activities[idx] = { ...activities[idx]!, ...p, id: p.id };
          }
          return { id: p.id };
        }
        const newId = `act-${activities.length + 1}`;
        activities.push({ ...p, id: newId, attemptCount: 0 });
        return { id: newId };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderAdminApp(["/admin/questoes"]);

    await waitFor(() => {
      expect(screen.getByText("Um algoritmo precisa ser finito.")).toBeTruthy();
    });

    // Duplica questão existente -> exibe estado explícito e botão Cancelar
    fireEvent.click(screen.getByRole("button", { name: "Duplicar questão" }));
    expect(screen.getByText("Duplicar questão (nova cópia)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    expect(
      (screen.getByPlaceholderText("Digite o enunciado em Markdown...") as HTMLTextAreaElement)
        .value,
    ).toBe("Um algoritmo precisa ser finito. (cópia)");

    // Transição direta Duplicar -> Editar (sem cancelar antes)
    fireEvent.click(screen.getByRole("button", { name: "Editar questão" }));
    expect(screen.getByText("Editar questão")).toBeTruthy();
    expect(
      (screen.getByPlaceholderText("Digite o enunciado em Markdown...") as HTMLTextAreaElement)
        .value,
    ).toBe("Um algoritmo precisa ser finito.");
    expect(screen.getByRole("button", { name: /Atualizar questão/i })).toBeTruthy();

    // Cancelar volta para Nova questão
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("Nova questão")).toBeTruthy();

    // Duplica novamente e salva a cópia
    fireEvent.click(screen.getByRole("button", { name: "Duplicar questão" }));
    fireEvent.click(screen.getByRole("button", { name: /Salvar questão/i }));
    await waitFor(() => {
      expect(screen.getByText("Um algoritmo precisa ser finito. (cópia)")).toBeTruthy();
    });

    // Exporta JSON e CSV
    fireEvent.click(screen.getByRole("button", { name: "Exportar JSON" }));
    fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    expect(createObjectUrlMock).toHaveBeenCalledTimes(2);
    expect(anchorClickSpy).toHaveBeenCalledTimes(2);
    expect(revokeObjectUrlMock).toHaveBeenCalledTimes(2);

    // Navega para Atividades
    fireEvent.click(
      within(screen.getByRole("navigation")).getByRole("link", { name: "Atividades" }),
    );
    await waitFor(() => {
      expect(screen.getByText("Treino de Variáveis")).toBeTruthy();
      expect(screen.getByText("Prova Final de Lógica")).toBeTruthy();
    });

    // Filtra por status (Rascunhos)
    fireEvent.change(screen.getByLabelText("Filtrar atividades por status"), {
      target: { value: "DRAFT" },
    });
    expect(screen.queryByText("Treino de Variáveis")).toBeNull();
    expect(screen.getByText("Prova Final de Lógica")).toBeTruthy();

    // Limpa filtros
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText("Treino de Variáveis")).toBeTruthy();

    // Toggle publicar rápido na atividade em rascunho
    fireEvent.click(screen.getByRole("button", { name: "Publicar atividade" }));
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Despublicar atividade" })).toHaveLength(2);
    });

    // Duplica atividade (pré-preenche como rascunho)
    fireEvent.click(screen.getAllByRole("button", { name: "Duplicar atividade" })[0]!);
    expect((screen.getByPlaceholderText(/Avaliação 01/i) as HTMLInputElement).value).toBe(
      "Treino de Variáveis (cópia)",
    );

    fireEvent.click(screen.getByRole("button", { name: /Criar atividade/i }));
    await waitFor(() => {
      expect(screen.getByText("Treino de Variáveis (cópia)")).toBeTruthy();
    });
  });

  it("permite reordenar questões manualmente em Atividades e executar ações em lote em Questões", async () => {
    window.localStorage.setItem("sala_do_templo_session_token", "admin-token");
    vi.spyOn(window, "confirm").mockReturnValue(true);

    const createObjectUrl = vi.fn(() => "blob:mock-bulk");
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjectUrl, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectUrl, configurable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    let questions = [
      {
        id: "q-1",
        axisId: "ax-1",
        type: "TRUE_FALSE" as const,
        promptMarkdown: "Questão Alfa",
        imageUrl: null,
        explanationMarkdown: null,
        createdAt: "2026-12-01T10:00:00Z",
        topicIds: [],
        options: [
          { id: "o-1", text: "Verdadeiro", isCorrect: true, orderIndex: 1 },
          { id: "o-2", text: "Falso", isCorrect: false, orderIndex: 2 },
        ],
      },
      {
        id: "q-2",
        axisId: "ax-1",
        type: "TRUE_FALSE" as const,
        promptMarkdown: "Questão Beta",
        imageUrl: null,
        explanationMarkdown: null,
        createdAt: "2026-12-01T10:05:00Z",
        topicIds: [],
        options: [
          { id: "o-3", text: "Verdadeiro", isCorrect: true, orderIndex: 1 },
          { id: "o-4", text: "Falso", isCorrect: false, orderIndex: 2 },
        ],
      },
    ];

    const savedActivityPayloads: Array<{ questionIds?: string[] }> = [];

    mockRpcCall.mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
      if (fnName === "auth_me") return { user: ADMIN_USER };
      if (fnName === "admin_list_axes") {
        return [
          {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica",
            description: null,
            passingGrade: 7,
            published: true,
          },
        ];
      }
      if (fnName === "admin_get_axis_detail") {
        return {
          axis: {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica",
            description: null,
            passingGrade: 7,
            published: true,
          },
          topics: [],
          students: [],
        };
      }
      if (fnName === "admin_list_questions") return [...questions];
      if (fnName === "admin_list_activities") return [];
      if (fnName === "admin_upsert_activity") {
        const payload = params?.p_payload as { questionIds?: string[] };
        savedActivityPayloads.push(payload);
        return { id: "act-new" };
      }
      if (fnName === "admin_delete_question") {
        questions = questions.filter((q) => q.id !== params?.p_question_id);
        return { ok: true };
      }
      throw new Error(`RPC inesperada: ${fnName}`);
    });

    renderAdminApp(["/admin/atividades"]);

    await waitFor(() => {
      expect(screen.getByText("Questão Alfa")).toBeTruthy();
      expect(screen.getByText("Questão Beta")).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText(/Avaliação 01/i), {
      target: { value: "Lista Ordenada" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Selecionar filtradas \(2\)/i }));

    await waitFor(() => {
      expect(screen.getByText(/Ordem das questões selecionadas \(2\)/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Mover questão 2 para cima" }));
    fireEvent.click(screen.getByRole("button", { name: /Criar atividade/i }));

    await waitFor(() => {
      expect(savedActivityPayloads).toHaveLength(1);
      expect(savedActivityPayloads[0]?.questionIds).toEqual(["q-2", "q-1"]);
    });

    // Navega para Banco de Questões e valida ações em lote
    fireEvent.click(
      within(screen.getByRole("navigation")).getByRole("link", { name: /Banco de Questões/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("Questão Alfa")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Selecionar visíveis \(2\)/i }));
    await waitFor(() => {
      expect(screen.getByText(/2 questão\(ões\) selecionada\(s\)/i)).toBeTruthy();
    });

    const bulkExportBtn = screen.getAllByRole("button", { name: /Exportar JSON/i })[1]!;
    fireEvent.click(bulkExportBtn);
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Excluir selecionadas \(2\)/i }));
    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith("admin_delete_question", { p_question_id: "q-1" });
      expect(mockRpcCall).toHaveBeenCalledWith("admin_delete_question", { p_question_id: "q-2" });
      expect(screen.getByText(/Nenhuma questão neste eixo/i)).toBeTruthy();
    });
  });
});

import { expect, test, type Page, type Route } from "@playwright/test";

const STUDENT_USER = {
  id: "stu-1",
  username: "ana.clara",
  displayName: "Ana Clara",
  role: "STUDENT",
};

const ADMIN_USER = {
  id: "adm-1",
  username: "admin",
  displayName: "Administrador",
  role: "ADMIN",
};

type RpcHandler = (
  fnName: string,
  body: Record<string, unknown>,
  route: Route,
) => Promise<void> | void;

async function fulfillJson(route: Route, data: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(data),
  });
}

async function mockSupabaseRpc(page: Page, handler: RpcHandler) {
  await page.route("**/rest/v1/rpc/*", async (route) => {
    const url = new URL(route.request().url());
    const fnName = url.pathname.split("/").pop() ?? "";
    const rawBody = route.request().postData() ?? "{}";
    const body = JSON.parse(rawBody) as Record<string, unknown>;
    await handler(fnName, body, route);
  });
}

test.describe("Fluxos E2E em navegador real — Sala do Templo", () => {
  test("login exibe mensagens amigáveis para erro de rede/DNS, credenciais inválidas e sucesso", async ({
    page,
  }) => {
    let loginAttempt = 0;

    await mockSupabaseRpc(page, async (fnName, _body, route) => {
      if (fnName === "auth_login") {
        loginAttempt += 1;
        if (loginAttempt === 1) {
          await route.abort("failed");
          return;
        }
        if (loginAttempt === 2) {
          await fulfillJson(route, { code: "P0001", message: "INVALID_CREDENTIALS" }, 400);
          return;
        }
        await fulfillJson(route, { token: "student-token", user: STUDENT_USER });
        return;
      }

      if (fnName === "auth_me") {
        await fulfillJson(route, { user: STUDENT_USER });
        return;
      }

      if (fnName === "student_get_dashboard") {
        await fulfillJson(route, {
          enrolledAxes: [],
          availableAxes: [],
          pendingActivities: [],
          recentAttempts: [],
          streakDays: 0,
          totalXp: 0,
        });
        return;
      }

      await fulfillJson(route, { message: `RPC não mockada: ${fnName}` }, 404);
    });

    await page.goto("/#/login");

    await page.getByLabel("Nome de Usuário").fill("ana.clara");
    await page.getByLabel("PIN de Acesso").fill("123456");

    // 1ª tentativa: erro de rede / DNS
    await page.getByRole("button", { name: /Entrar na Sala do Templo/i }).click();
    await expect(page.getByText("Sem conexão com o servidor")).toBeVisible();
    await expect(page.getByText(/Failed to fetch/i)).toHaveCount(0);

    // 2ª tentativa: credenciais inválidas
    await page.getByRole("button", { name: /Entrar na Sala do Templo/i }).click();
    await expect(page.getByText(/Nome de usuário ou PIN inválidos/i)).toBeVisible();

    // 3ª tentativa: sucesso
    await page.getByRole("button", { name: /Entrar na Sala do Templo/i }).click();
    await expect(page).toHaveURL(/#\/aluno/);
    await expect(page.getByText(/Ana Clara/i).first()).toBeVisible();
  });

  test("aluno resolve atividade, confirma envio no modal e visualiza nota final", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("sala_do_templo_session_token", "student-token");
    });

    await mockSupabaseRpc(page, async (fnName, _body, route) => {
      if (fnName === "auth_me") {
        await fulfillJson(route, { user: STUDENT_USER });
        return;
      }
      if (fnName === "student_get_dashboard") {
        await fulfillJson(route, {
          enrolledAxes: [
            {
              id: "ax-1",
              code: "LOG-01",
              name: "Lógica de Programação",
              description: "Fundamentos de algoritmos.",
              passingGrade: 7,
              enrolledAt: "2026-04-01T10:00:00Z",
              average: 7.5,
              isPassing: true,
              totalGradedActivities: 1,
              completedGradedActivities: 0,
              pendingCount: 1,
            },
          ],
          availableAxes: [],
          pendingActivities: [
            {
              id: "act-practice",
              axisId: "ax-1",
              axisName: "Lógica de Programação",
              title: "Treino 01 — Variáveis",
              mode: "PRACTICE",
              endsAt: null,
              maxAttempts: null,
            },
          ],
          recentAttempts: [],
          streakDays: 2,
          totalXp: 120,
        });
        return;
      }
      if (fnName === "student_start_attempt") {
        await fulfillJson(route, {
          attempt: {
            id: "att-99",
            activityId: "act-practice",
            attemptNumber: 1,
            status: "IN_PROGRESS",
            score: null,
            startedAt: new Date().toISOString(),
            submittedAt: null,
          },
          activity: {
            id: "act-practice",
            axisId: "ax-1",
            axisName: "Lógica de Programação",
            title: "Treino 01 — Variáveis",
            description: "Treino rápido de tipos básicos.",
            mode: "PRACTICE",
            maxAttempts: null,
            startsAt: null,
            endsAt: null,
            gradePolicy: "HIGHEST",
            feedbackPolicy: "IMMEDIATE",
            shuffleQuestions: false,
            shuffleOptions: false,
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
        });
        return;
      }
      if (fnName === "student_save_answer") {
        await fulfillJson(route, {
          ok: true,
          questionId: "q-1",
          selectedOptionId: "opt-b",
          feedback: {
            isCorrect: true,
            correctOptionId: "opt-b",
            explanationMarkdown: "O tipo boolean armazena verdadeiro ou falso.",
          },
        });
        return;
      }
      if (fnName === "student_submit_attempt") {
        await fulfillJson(route, {
          attempt: {
            id: "att-99",
            activityId: "act-practice",
            attemptNumber: 1,
            status: "SUBMITTED",
            score: 10,
            submittedAt: new Date().toISOString(),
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
        });
        return;
      }

      await fulfillJson(route, { message: `RPC não mockada: ${fnName}` }, 404);
    });

    await page.goto("/#/aluno");
    await expect(page.getByText("Treino 01 — Variáveis")).toBeVisible();

    await page.getByText("Treino 01 — Variáveis").click();
    await expect(page.getByText("Qual tipo armazena valores lógicos?")).toBeVisible();

    await page.getByRole("button", { name: /boolean/i }).click();
    await expect(page.getByText("Resposta correta!")).toBeVisible();

    await page.getByRole("button", { name: /Finalizar tentativa/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText(/Revisão antes de enviar/i)).toBeVisible();

    await page.getByRole("button", { name: /Confirmar envio/i }).click();
    await expect(page.getByText("10,00", { exact: true })).toBeVisible();
    await expect(page.getByText("boolean (Correta)")).toBeVisible();
  });

  test("admin acessa Banco de Questões, lista existentes e cadastra nova questão", async ({
    page,
  }) => {
    const questions = [
      {
        id: "q-existing",
        axisId: "ax-1",
        type: "TRUE_FALSE",
        promptMarkdown: "Um algoritmo sempre precisa de uma sequência finita de passos.",
        imageUrl: null,
        explanationMarkdown: "Finitude é propriedade fundamental de um algoritmo.",
        topicIds: ["t-1"],
        options: [
          { id: "o-1", text: "Verdadeiro", isCorrect: true, orderIndex: 0 },
          { id: "o-2", text: "Falso", isCorrect: false, orderIndex: 1 },
        ],
      },
    ];

    await mockSupabaseRpc(page, async (fnName, body, route) => {
      if (fnName === "auth_login") {
        await fulfillJson(route, { token: "admin-token", user: ADMIN_USER });
        return;
      }
      if (fnName === "auth_me") {
        await fulfillJson(route, { user: ADMIN_USER });
        return;
      }
      if (fnName === "admin_get_dashboard") {
        await fulfillJson(route, {
          counts: {
            axes: 1,
            topics: 1,
            students: 2,
            questions: questions.length,
            publishedActivities: 1,
            submittedAttempts: 1,
          },
          criticalTopics: [],
          recentActivity: [],
        });
        return;
      }
      if (fnName === "admin_list_axes") {
        await fulfillJson(route, [
          {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica de Programação",
            description: "Fundamentos.",
            passingGrade: 7,
            topicCount: 1,
            questionCount: questions.length,
            activityCount: 1,
            enrolledCount: 2,
          },
        ]);
        return;
      }
      if (fnName === "admin_get_axis_detail") {
        await fulfillJson(route, {
          axis: {
            id: "ax-1",
            code: "LOG-01",
            name: "Lógica de Programação",
            description: "Fundamentos.",
            passingGrade: 7,
          },
          topics: [
            {
              id: "t-1",
              axisId: "ax-1",
              parentTopicId: null,
              code: "1.1",
              name: "Algoritmos",
              orderIndex: 1,
            },
          ],
        });
        return;
      }
      if (fnName === "admin_list_questions") {
        await fulfillJson(route, questions);
        return;
      }
      if (fnName === "admin_upsert_question") {
        const payload = body.p_payload as {
          axisId: string;
          type: "MULTIPLE_CHOICE" | "TRUE_FALSE";
          promptMarkdown: string;
          explanationMarkdown: string | null;
          topicIds: string[];
          options: { text: string; isCorrect: boolean }[];
        };
        const created = {
          id: `q-${questions.length + 1}`,
          axisId: payload.axisId,
          type: payload.type,
          promptMarkdown: payload.promptMarkdown,
          imageUrl: null,
          explanationMarkdown: payload.explanationMarkdown,
          topicIds: payload.topicIds,
          options: payload.options.map((opt, index) => ({
            id: `new-opt-${index}`,
            text: opt.text,
            isCorrect: opt.isCorrect,
            orderIndex: index,
          })),
        };
        questions.push(created);
        await fulfillJson(route, { id: created.id });
        return;
      }

      await fulfillJson(route, { message: `RPC não mockada: ${fnName}` }, 404);
    });

    await page.goto("/#/login");
    await page.getByLabel("Nome de Usuário").fill("admin");
    await page.getByLabel("PIN de Acesso").fill("123456");
    await page.getByRole("button", { name: /Entrar na Sala do Templo/i }).click();

    await expect(page).toHaveURL(/#\/admin/);
    await page.getByRole("navigation").getByRole("link", { name: "Banco de Questões" }).click();
    await expect(page).toHaveURL(/#\/admin\/questoes/);
    await expect(
      page.getByText("Um algoritmo sempre precisa de uma sequência finita de passos."),
    ).toBeVisible();

    const promptText = "Qual estrutura repete um bloco enquanto uma condição for verdadeira?";
    await page.getByPlaceholder("Digite o enunciado em Markdown...").fill(promptText);

    await page.getByPlaceholder("Alternativa A").fill("while");
    await page.getByPlaceholder("Alternativa B").fill("switch");

    await page.getByRole("button", { name: /Salvar questão/i }).click();

    await expect(page.getByRole("article").filter({ hasText: promptText })).toBeVisible();
  });

  test("layout responsivo mobile (390x844) exibe navegação inferior do aluno e drawer do admin", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    let currentRole: "STUDENT" | "ADMIN" = "STUDENT";

    await page.addInitScript(() => {
      window.localStorage.setItem("sala_do_templo_session_token", "mobile-token");
    });

    await mockSupabaseRpc(page, async (fnName, _body, route) => {
      if (fnName === "auth_me") {
        await fulfillJson(route, { user: currentRole === "ADMIN" ? ADMIN_USER : STUDENT_USER });
        return;
      }
      if (fnName === "student_get_dashboard") {
        await fulfillJson(route, {
          enrolledAxes: [],
          availableAxes: [],
          pendingActivities: [],
        });
        return;
      }
      if (fnName === "student_get_diagnostics") {
        await fulfillJson(route, { axes: [], topics: [], answers: [] });
        return;
      }
      if (fnName === "admin_get_dashboard") {
        await fulfillJson(route, {
          counts: {
            axes: 1,
            topics: 1,
            students: 1,
            questions: 1,
            publishedActivities: 1,
            submittedAttempts: 0,
          },
          criticalTopics: [],
        });
        return;
      }

      await fulfillJson(route, { message: `RPC não mockada: ${fnName}` }, 404);
    });

    await page.goto("/#/aluno");
    const studentBottomNav = page.getByRole("navigation", { name: "Navegação do estudante" });
    await expect(studentBottomNav).toBeVisible();
    await expect(studentBottomNav.getByRole("link", { name: "Eixos" })).toBeVisible();
    await expect(studentBottomNav.getByRole("link", { name: "Desempenho" })).toBeVisible();
    await expect(studentBottomNav.getByRole("link", { name: "Perfil" })).toBeVisible();

    await studentBottomNav.getByRole("link", { name: "Desempenho" }).click();
    await expect(page).toHaveURL(/#\/aluno\/desempenho/);

    await studentBottomNav.getByRole("link", { name: "Perfil" }).click();
    await expect(page).toHaveURL(/#\/aluno\/perfil/);

    currentRole = "ADMIN";
    await page.goto("about:blank");
    await page.goto("/#/admin");
    await expect(page.getByRole("heading", { name: /Visão Geral/i })).toBeVisible();

    const openDrawerBtn = page.getByRole("button", { name: "Abrir menu" });
    await expect(openDrawerBtn).toBeVisible();
    await openDrawerBtn.click();

    await expect(page.getByRole("button", { name: "Fechar menu" })).toBeVisible();
    const drawerNav = page.getByRole("navigation");
    await expect(drawerNav.getByRole("link", { name: "Eixos de Conhecimento" })).toBeVisible();
    await expect(drawerNav.getByRole("link", { name: "Boletins e Diagnóstico" })).toBeVisible();

    await page.getByRole("button", { name: "Fechar menu" }).click();
    await expect(page.getByRole("button", { name: "Fechar menu" })).toHaveCount(0);
  });

  test("redireciona rotas protegidas entre perfis STUDENT e ADMIN", async ({ page }) => {
    let activeUser = STUDENT_USER;

    await page.addInitScript(() => {
      window.localStorage.setItem("sala_do_templo_session_token", "role-token");
    });

    await mockSupabaseRpc(page, async (fnName, _body, route) => {
      if (fnName === "auth_me") {
        await fulfillJson(route, { user: activeUser });
        return;
      }
      if (fnName === "student_get_dashboard") {
        await fulfillJson(route, {
          enrolledAxes: [],
          availableAxes: [],
          pendingActivities: [],
        });
        return;
      }
      if (fnName === "admin_get_dashboard") {
        await fulfillJson(route, {
          counts: {
            axes: 0,
            topics: 0,
            students: 0,
            questions: 0,
            publishedActivities: 0,
            submittedAttempts: 0,
          },
          criticalTopics: [],
        });
        return;
      }

      await fulfillJson(route, { message: `RPC não mockada: ${fnName}` }, 404);
    });

    // Estudante tentando acessar /#/admin é redirecionado para /#/aluno
    await page.goto("/#/admin");
    await expect(page).toHaveURL(/#\/aluno$/);
    await expect(page.getByRole("heading", { name: /Meus Eixos de Conhecimento/i })).toBeVisible();

    // Administrador tentando acessar /#/aluno é redirecionado para /#/admin
    activeUser = ADMIN_USER;
    await page.goto("about:blank");
    await page.goto("/#/aluno");
    await expect(page).toHaveURL(/#\/admin$/);
    await expect(page.getByRole("heading", { name: /Visão Geral/i })).toBeVisible();
  });
});

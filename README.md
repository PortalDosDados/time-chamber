# Sala do Templo (`time-chamber`)

Plataforma web responsiva de estudos, exercícios e avaliações organizada por **Eixos de Conhecimento**, com frontend estático (React + Vite) pronto para GitHub Pages e backend PostgreSQL, RPCs `SECURITY DEFINER`, RLS e Storage no **Supabase**.

## Principais Recursos

- **Autenticação LGPD-friendly sem e-mail**: login com `username` + PIN, sem coleta de e-mail, CPF, telefone ou data de nascimento. Contas de estudantes são criadas exclusivamente pelo administrador (individualmente ou em lote).
- **Hierarquia por Eixos de Conhecimento**: `KnowledgeAxis → Topic (árvore recursiva) → Question / Activity`, com inscrição livre dos estudantes nos eixos publicados.
- **Correção server-side e anti-cola**: validação e cálculo oficial de notas no PostgreSQL (`student_submit_attempt`), sem expor gabarito antes do permitido por `feedback_policy` (`IMMEDIATE`, `AFTER_SUBMIT`, `AFTER_DEADLINE`).
- **Média e diagnóstico hierárquico**: notas na escala `0`–`10`, política `HIGHEST` ou `LATEST` por atividade, média aritmética simples (corte padrão `7.0`) e semáforo por tópico (`GREEN` ≥ 70%, `YELLOW` 50%–69%, `RED` < 50%).
- **Gamificação e revisão guiada**: progresso visual por tópico, ranking opt-in, revisão guiada por eixo e acompanhamento de engajamento no painel administrativo.
- **Produtividade do administrador**: cadastro de estudantes em lote, filtros no banco de questões, importação de questões (JSON/CSV), montagem rápida/sorteio de questões em atividades e exportação de boletim em Excel (`.xlsx`).
- **Segurança e conteúdo**: RLS ativado em todas as 13 tabelas `public.*` sem acesso direto via `anon`, rate limit de login, tokens de sessão aleatórios (7 dias) e renderização Markdown segura (sem HTML bruto).

## Stack

- **Frontend**: React 19, TypeScript (`strict: true`), React Router (`HashRouter`), Vite 6, Tailwind CSS 4, Lucide Icons.
- **Conteúdo & Dados**: `@supabase/supabase-js`, `react-markdown`, `remark-gfm`, `rehype-highlight`, `highlight.js`, `write-excel-file`, `zod`.
- **Qualidade & Testes**: Vitest, `@testing-library/react`, `jsdom`, ESLint, Prettier.
- **CI/CD**: GitHub Actions (`.github/workflows/deploy.yml`) e Dependabot.

## Estrutura do Projeto

```text
.
├── .github/                  # Pipeline CI/deploy GitHub Pages e Dependabot
├── src/
│   ├── components/           # Componentes reutilizáveis (Markdown, Diagnóstico, Banner, etc.)
│   ├── contexts/             # AuthContext e ToastContext
│   ├── lib/                  # Cliente Supabase (rpcCall) e motores puros
│   │   ├── exporters/        # Exportação de boletim (.xlsx)
│   │   └── importers/        # Importação de questões e estudantes em lote
│   ├── pages/
│   │   ├── LoginPage.tsx
│   │   ├── admin/            # Painel administrativo (/#/admin/*)
│   │   └── aluno/            # Área do estudante (/#/aluno/*)
│   ├── types/                # Tipos de domínio
│   └── App.tsx               # Rotas e proteção por papel (ADMIN | STUDENT)
├── supabase/
│   ├── migrations/           # 001_schema.sql .. 004_storage.sql
│   ├── full_setup.sql        # Script consolidado para SQL Editor
│   ├── seed.sql              # Admin inicial e eixos de exemplo
│   └── README.md             # Passo a passo de setup no Supabase
└── tests/                    # Suítes unitárias, invariantes SQL e fluxos E2E
```

## Pré-requisitos

- Node.js 22+ e `npm` (este projeto não utiliza `pnpm`).
- Projeto no [Supabase](https://supabase.com) para persistência e RPCs.

## Configuração Local

1. Instale as dependências:

   ```bash
   npm ci
   ```

2. Configure o banco de dados seguindo [supabase/README.md](./supabase/README.md) (executando `supabase/full_setup.sql` ou as migrations `001`–`004` + `seed.sql` no SQL Editor do Supabase).

3. Copie `.env.example` para `.env.local` e preencha com os dados públicos do seu projeto:

   ```env
   VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
   VITE_SUPABASE_ANON_KEY=sua-anon-key-publica
   VITE_SUPABASE_STORAGE_BUCKET=question-images
   VITE_BASE_PATH=/
   ```

   > Nunca utilize `service_role` no frontend nem versione arquivos `.env*`.

4. Inicie o servidor de desenvolvimento:

   ```bash
   npm run dev
   ```

## Rotas Principais

- **Autenticação**: `/#/login`
- **Administrador** (`/#/admin/*`):
  - `/#/admin` — Dashboard
  - `/#/admin/eixos` e `/#/admin/eixos/:axisId` — Eixos de conhecimento e tópicos
  - `/#/admin/alunos` — Gestão e cadastro de estudantes (individual e em lote)
  - `/#/admin/questoes` — Banco de questões, filtros e importação
  - `/#/admin/atividades` — Criação e montagem rápida de atividades
  - `/#/admin/relatorios` — Relatórios e exportação de boletim
- **Estudante** (`/#/aluno/*`):
  - `/#/aluno` — Dashboard e eixos
  - `/#/aluno/eixos/:axisId` e `/#/aluno/eixos/:axisId/revisao` — Eixo e revisão guiada
  - `/#/aluno/atividades/:activityId` e `/#/aluno/tentativas/:attemptId` — Resolução e resultado
  - `/#/aluno/desempenho` — Diagnóstico por tópicos
  - `/#/aluno/perfil` — Perfil, preferências e troca de PIN

## Scripts Disponíveis

| Comando                | Descrição                                      |
| ---------------------- | ---------------------------------------------- |
| `npm run dev`          | Inicia o servidor Vite em modo desenvolvimento |
| `npm run build`        | Gera o bundle estático em `dist/`              |
| `npm run preview`      | Visualiza localmente o bundle gerado           |
| `npm run typecheck`    | Executa verificação de tipos (`tsc --noEmit`)  |
| `npm run lint`         | Executa análise estática com ESLint            |
| `npm run test`         | Executa a suíte de testes Vitest               |
| `npm run test:watch`   | Executa testes em modo watch                   |
| `npm run format`       | Formata o código com Prettier                  |
| `npm run format:check` | Verifica formatação sem alterar arquivos       |

## CI e Deploy (GitHub Pages)

O workflow [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) roda automaticamente em push na branch `main` e via `workflow_dispatch`:

1. Executa `npm ci`, `typecheck`, `lint`, `test` e `build` com `VITE_BASE_PATH=/time-chamber/`.
2. O deploy para o GitHub Pages é executado manualmente (`workflow_dispatch`) ou quando a variável de repositório `ENABLE_PAGES_DEPLOY` está definida como `true`.
3. Configure os secrets `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas configurações do repositório.

## Segurança e Banco de Dados

Consulte [supabase/README.md](./supabase/README.md) para detalhes do primeiro acesso do administrador, estrutura das migrations e conferência das políticas de RLS.

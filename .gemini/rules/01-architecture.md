# 01 — Arquitetura & Fronteiras de Camada

## Mapa de Diretórios (`DIRETRIZ`)

- `supabase/migrations/` (`001_schema.sql`..`004_storage.sql`): DDL, enums, RLS, funções `SECURITY DEFINER`, Storage.
- `supabase/seed.sql`: conta inicial `admin` e eixos de conhecimento iniciais de exemplo.
- `src/lib/supabase.ts`: cliente `@supabase/supabase-js` e wrapper `rpcCall<T>(fnName, params)`.
- `src/lib/{grading,diagnostics,shuffle}.ts`: motores puros de cálculo de notas, diagnóstico hierárquico e embaralhamento.
- `src/lib/importers/`: `questions.ts` (JSON/CSV/Excel de questões).
- `src/lib/exporters/`: `grades-excel.ts` (exportação `.xlsx`/`.csv` de boletim por eixo).
- `src/contexts/`: `AuthContext.tsx` (sessão via `localStorage`, `auth_login`, `auth_register` e `auth_me`).
- `src/components/`: componentes reutilizáveis (ex.: `MarkdownContent.tsx`, `DiagnosticsView.tsx`, `Banner.tsx`).
- `src/pages/`: `LoginPage.tsx`, `admin/*` (`/#/admin/*` com `AdminAxesPage.tsx`, `AdminAxisDetailPage.tsx`) e `aluno/*` (`/#/aluno/*` com `StudentAxisPage.tsx`).
- `tests/`: suítes Vitest para motores puros, invariantes SQL e fluxos E2E.
- `.github/workflows/deploy.yml`: pipeline CI e deploy estático para GitHub Pages.

## Regras de Importação & Acoplamento (`DIRETRIZ`)

- `SEMPRE` usar o alias `@/*` (mapeado para `src/*`) nos imports internos de código em `src/`.
- `SEMPRE` manter `src/lib/{grading,diagnostics,shuffle}.ts`, `src/lib/importers/*` e `src/lib/exporters/*` como funções puras, sem importar React, contexto ou `supabase.ts`.
- `NUNCA` consultar tabelas `public.*` diretamente via `supabase.from(...)` no frontend; `SEMPRE` passar por `rpcCall<T>()`.
- `SEMPRE` centralizar tratamento de sessão expirada e injeção de token em `src/lib/supabase.ts` e `src/contexts/AuthContext.tsx`.
- `NUNCA` acoplar lógica de correção ou cálculo oficial no frontend como fonte de verdade; frontend calcula apenas apoio/preview de UI.

## Roteamento & Hospedagem Estática (`DIRETRIZ`)

- `SEMPRE` usar `HashRouter` (`/login`, `/admin/*`, `/aluno/*`) com `ProtectedRoute` validando `role` (`ADMIN` | `STUDENT`).
- `SEMPRE` configurar `base` dinâmico em `vite.config.ts` via `process.env.VITE_BASE_PATH || "/"` (ex.: `/time-chamber/` no GitHub Pages).
- `NUNCA` depender de SSR, API routes Node.js ou cookies `HttpOnly`.

## Modelo de Conhecimento (`DIRETRIZ`)

- `NUNCA` criar entidades escolares/institucionais como `Course`, `Module`, `ClassGroup` ou `CurricularUnit`; a hierarquia direta é `KnowledgeAxis -> Topic (árvore recursiva via parent_topic_id) -> Question / Activity`.
- `SEMPRE` permitir inscrição livre do aluno em qualquer `KnowledgeAxis` publicado via `axis_enrollments`.

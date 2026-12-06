# 03 — Testes & Checklist de Qualidade

## Stack & Estrutura de Testes (`DIRETRIZ`)

- Framework e ambiente: `vitest`, `@testing-library/react`, `jsdom`.
- Diretório obrigatório: `tests/` na raiz do projeto.
- Suítes mínimas planejadas:
  - `tests/grading.test.ts`: escala `0`–`10`, peso igual, `HIGHEST` vs `LATEST`, média aritmética simples e corte `>= 7.0`.
  - `tests/diagnostics.test.ts`: propagação hierárquica de subassuntos em eixos, cálculo percentual, semáforo (`GREEN`/`YELLOW`/`RED`) e ordenação de dificuldades.
  - `tests/shuffle.test.ts`: Fisher-Yates preservando conjunto e unicidade de IDs.
  - `tests/questions-and-grades.test.ts`: importação JSON/CSV de questões e exportação de boletim por Eixo de Conhecimento.
  - `tests/sql-migrations.test.ts`: invariantes de schema (13 tabelas), RLS, `SECURITY DEFINER`, anti-cola e sincronismo com `full_setup.sql`.
  - `tests/smoke.test.tsx`, `tests/frontend-auth-and-markdown.test.tsx`, `tests/e2e-admin-flows.test.tsx`, `tests/e2e-student-flows.test.tsx`.

## Convenções de Mocks & Isolamento (`DIRETRIZ`)

- `SEMPRE` testar `src/lib/{grading,diagnostics,shuffle}.ts`, `src/lib/importers/*` e `src/lib/exporters/*` sem mocks de rede ou Supabase.
- `SEMPRE` mockar apenas `rpcCall` (`src/lib/supabase.ts`) ao testar contextos/componentes React, evitando chamadas reais ao Supabase em testes unitários.
- `NUNCA` relaxar asserções, pular testes falhos (`it.skip`) ou mascarar erros de tipagem para passar verificação.

## Checklist Obrigatório Antes de Concluir Qualquer Tarefa (`DIRETRIZ`)

1. `npm run typecheck` (`npx tsc --noEmit`) sem erros.
2. `npm run lint` sem erros.
3. `npm run test` (`npx vitest run`) com 100% dos testes passando.
4. `npm run build` concluído sem erros.
5. `SEMPRE` verificar que nenhum arquivo fora do escopo solicitado foi alterado.
6. `NUNCA` adicionar nova dependência ao `package.json` sem aprovação explícita do usuário.
7. `NUNCA` declarar conclusão com base em comando não executado após a última edição.

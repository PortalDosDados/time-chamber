# 00 — Visão Geral & Stack (`Sala do Templo`)

## Escopo (`DIRETRIZ`)

- Plataforma web responsiva e independente de estudos, exercícios e avaliações por **Eixos de Conhecimento** (`Sala do Templo`), repositório `time-chamber`, preparada para hospedagem estática (GitHub Pages quando pública) com backend PostgreSQL, RPCs e Storage no Supabase.
- Autenticação LGPD-friendly sem e-mail (`username` + PIN) com contas de estudantes criadas exclusivamente pelo administrador, inscrição livre em eixos publicados, correção server-side, média aritmética simples (corte padrão `7.0`), diagnóstico hierárquico por tópicos e importação de questões em lote (JSON/CSV/Excel).

## Runtime & Ferramentas

- `OBSERVADO`: Node.js `v24.21.0`, npm `11.19.0`; `pnpm` ausente no ambiente.

## Stack (`DIRETRIZ`)

- Frontend SPA: `react`, `react-dom`, `react-router-dom` (`HashRouter`), `typescript` (`strict: true`, `@/* -> src/*`), `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/postcss`.
- Dados & BaaS: `@supabase/supabase-js` (PostgreSQL, `pgcrypto`, RLS, Storage).
- Parsers & UI: `write-excel-file`, `react-markdown`, `remark-gfm`, `rehype-highlight`, `highlight.js`, `lucide-react`.
- Qualidade & Testes: `zod`, `vitest`, `@testing-library/react`, `jsdom`, `@playwright/test`, `eslint`, `prettier`.
- CI/CD: GitHub Actions (`.github/workflows/deploy.yml`) com validação obrigatória de CI e deploy opcional para GitHub Pages.

## Comandos Fundamentais (`DIRETRIZ`)

- Instalação limpa (CI): `npm ci`.
- Desenvolvimento local: `npm run dev`.
- Preview local do bundle: `npm run preview`.
- Build estático: `npm run build`.
- Typecheck: `npm run typecheck` (`npx tsc --noEmit`).
- Testes: `npm run test` (`npx vitest run`).
- Lint e formatação: `npm run lint` e `npm run format`.

## Restrições Globais

- `SEMPRE` responder ao usuário em Português.
- `NUNCA` instalar ou assumir `pnpm`; usar `npm`.
- `NUNCA` criar arquivos de aplicação sem respeitar as diretrizes de `.gemini/rules/`.

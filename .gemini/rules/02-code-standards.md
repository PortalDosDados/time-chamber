# 02 — Padrões de Código & Domínio

## TypeScript & Qualidade Estática (`DIRETRIZ`)

- `SEMPRE` habilitar `"strict": true`, `"noUnusedLocals": true` e `"noUnusedParameters": true` no `tsconfig.json`.
- `NUNCA` usar `any` sem justificativa documentada; preferir tipos explícitos e `unknown` com narrowing.
- `SEMPRE` validar payloads externos (importação JSON/CSV e formulários críticos) com `zod`.
- `SEMPRE` manter código conforme `eslint` e `prettier` (`npm run lint`, `npm run format`).

## UI, Responsividade & Renderização (`DIRETRIZ`)

- `SEMPRE` projetar interfaces mobile-first (smartphone e desktop): navegação inferior no aluno (`Eixos`, `Desempenho`, `Perfil`) e sidebar/drawer no admin.
- `SEMPRE` renderizar enunciados/explicações via `MarkdownContent.tsx` (`react-markdown` + `remark-gfm` + `rehype-highlight`).
- `NUNCA` habilitar HTML bruto (`rehype-raw`, `dangerouslySetInnerHTML`) em conteúdo Markdown por risco de XSS sobre token em `localStorage`.

## Regras de Domínio no Código (`DIRETRIZ`)

- Notas de atividade: escala fixa `0` a `10`, peso igual entre questões `(acertos / total) * 10`.
- Nota da atividade com múltiplas tentativas: `HIGHEST` (padrão) ou `LATEST` conforme `grade_policy`.
- Média do Eixo: `SEMPRE` aritmética simples entre atividades avaliativas, corte padrão `7.0` (`passing_grade`).
- Diagnóstico hierárquico: propagar acertos/erros de subassuntos para tópicos pais sem dupla contagem; semáforo `GREEN` (>= 70%), `YELLOW` (50%–69%), `RED` (< 50%).
- Embaralhamento: usar Fisher-Yates em `src/lib/shuffle.ts` preservando integridade dos IDs.
- Identificador de usuário (`username`): `3` a `32` caracteres no padrão `^[a-z0-9][a-z0-9._-]{2,31}$`, sempre normalizado em minúsculas.
- Identidade visual/nomenclatura na UI: `SEMPRE` usar **Sala do Templo** em títulos, cabeçalhos e `index.html`.

# Roadmap — Sala do Templo (`time-chamber`)

Registro centralizado da evolução do projeto: etapas concluídas, estado atual, dívidas técnicas e próximos passos priorizados.

## Estado Atual

- **Branch principal:** `main`
- **Último commit registrado:** `d1d73fd` (`chore: atualiza SHAs do CI, configura manualChunks e atualiza docs/ROADMAP`)
- **Produção (GitHub Pages):** `https://portaldosdados.github.io/time-chamber/`
- **Backend:** Supabase (PostgreSQL, RPCs `SECURITY DEFINER`, RLS em todas as tabelas `public.*`, Storage para imagens de questões)
- **Qualidade e Testes (última validação local):**
  - `vitest` + cobertura V8 (`format:check`, `typecheck`, `lint`, `test:coverage`, `test:e2e`, `build`)
  - `12` arquivos de teste / `44` testes unitários e de integração (`85,77%` statements/lines, `73,58%` branches, `63,06%` functions)
  - `3` fluxos E2E com Playwright no Chromium (`e2e/sala-do-templo.spec.ts`)

---

## Etapas Concluídas

### 1. Fundação e Arquitetura Inicial

- `48eac7b` — Versão inicial independente da plataforma Sala do Templo com hierarquia por **Eixos de Conhecimento** (`KnowledgeAxis → Topic → Question / Activity`), correção server-side e painel administrativo/estudante.
- `acffe4a` — Remoção do auto-cadastro público e criação do cadastro de estudantes exclusivamente pelo administrador (aderência LGPD sem coleta de e-mail/CPF).

### 2. Engajamento, UX e Segurança Base

- `6af6fe9` — Progresso visual por tópico, gamificação com ranking opt-in, revisão guiada por eixo e indicadores de engajamento no painel admin.
- `a285b00` — Confirmação antes de encerrar sessão ao clicar em sair.
- `9ad1f7a` — Limpeza de mensagem informativa de rodapé na tela de login.
- `63d11a7` — Endurecimento de trigger SQL, fixação de SHAs no CI, ativação do Dependabot e eliminação de vulnerabilidades `npm`.

### 3. Produtividade do Administrador e Área do Aluno

- `995b6da` — Cadastro de estudantes em lote, filtros no banco de questões e montagem rápida de atividades.
- `1e4ef4b` — Melhoria na resolução de atividades do aluno e adição do `README.md`.
- `c04385d` — Melhoria nas mensagens de erro de rede e autenticação na tela de login.

### 4. Infraestrutura e Qualidade Contínua (CI/CD)

- `fccee43` — Workflow de _keep-alive_ do Supabase para evitar pausa por inatividade.
- `c4f6975` — Adição de testes E2E com Playwright, cobertura mínima no Vitest (`vite.config.ts`) e `format:check` no pipeline `.github/workflows/deploy.yml`.

### 5. Gestão Avançada e Polimentos do Painel Admin

- `98c332c` — Duplicação e exportação de questões (JSON/CSV compatíveis com o importador), duplicação de atividades, publicação/ocultação rápida e filtros em Atividades.
- `c4fd8a8` — Correção da transição `Duplicar → Editar → Cancelar → Duplicar`, scroll automático ao formulário, ajuste de grid na inclusão de tópicos, badges sem quebra de linha em Relatórios e melhoria de placeholders.

### 6. Gamificação Enxuta (100% Frontend)

- `0d3128b` — Evolução visual sem alterações no banco de dados:
  - **Feedback ao vivo ao responder:** barra de progresso (`role="progressbar"`) e contador de **combo de acertos seguidos** na Revisão Guiada e em atividades com `feedbackPolicy === "IMMEDIATE"` (preservando anti-cola em avaliações).
  - **Celebrações leves em CSS:** componente `CelebrationBurst` (sem libs pesadas, respeitando `prefers-reduced-motion`), destaque de **Melhor Combo** e **"+X XP"** no resumo final, e detecção de subida de nível / nova conquista via `localStorage` no Dashboard do aluno.
  - **Trilha visual no eixo:** nós circulares conectados com cores de status e estrela para tópicos dominados (`≥ 70%`) na Trilha de Domínio por Tópico.
  - **Fora de escopo deliberadamente:** vidas/corações que bloqueiam estudo, loja virtual/moedas e ligas com promoção/rebaixamento.
- `4dfeb83` — Alinhamento vertical dos nós da trilha visual entre tópico pai e subtópicos e `whitespace-nowrap` no status da ofensiva diária.

### 7. Higiene e Estabilidade Técnica

- `d1d73fd` — Atualização dos SHAs das GitHub Actions em `.github/workflows/deploy.yml` (Node.js 22/24, zero warnings), configuração de `manualChunks` no `vite.config.ts` (`index-*.js` reduzido de `604,7 kB` para `322,2 kB`) e atualização de `.gemini/rules/00-overview.md` (`write-excel-file` e `@playwright/test`).

### 8. Produtividade do Admin (Reordenação e Ações em Lote)

- (pendente de commit) Reordenação manual de questões selecionadas em **Atividades** (`Mover para cima`, `Mover para baixo`, `Remover`, aproveitando `order_index` já suportado pelas RPCs) e ações em lote no **Banco de Questões** (seleção múltipla, selecionar visíveis, exportar JSON/CSV das selecionadas e exclusão em lote com confirmação).

---

## Backlog — Próximos Passos

### Prioridade Média (Evoluções de Produto)

- [ ] **Evolução do fluxo de revisão e diagnóstico**: atalhos diretos para criar atividades de reforço a partir de tópicos em amarelo/vermelho.

### Prioridade Normal (Testes e Cobertura)

- [ ] **Aumentar cobertura de `src/lib/supabase.ts`**: cobrir cenários de erro de rede, timeout e respostas inesperadas (atualmente em ~`37,43%`).
- [ ] **Expandir suíte E2E (Playwright)**: adicionar cenários em viewport mobile e validação de redirecionamento de rotas protegidas (`ADMIN` vs `STUDENT`).
- [ ] **Checklist de regressão visual**: validar periodicamente os módulos do painel Admin e área do Estudante em resoluções menores (`1024×768` e mobile).

---

## Convenção de Atualização

Sempre que uma entrega relevante for concluída e enviada para `main`:

1. Mova o item concluído do **Backlog** para **Etapas Concluídas** com o hash do commit.
2. Atualize os indicadores da seção **Estado Atual** (último commit e métricas de testes/cobertura, se houver mudança).
3. Registre novas dívidas técnicas ou melhorias identificadas durante o uso em produção.

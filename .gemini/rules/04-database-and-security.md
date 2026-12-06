# 04 — Banco de Dados, LGPD & Segurança

## Privacidade & LGPD (`DIRETRIZ`)

- `NUNCA` coletar ou armazenar e-mail, CPF, telefone ou data de nascimento.
- `NUNCA` criar auto-cadastro público; contas de estudantes são criadas exclusivamente pelo administrador via RPC `admin_create_student(p_token, p_username, p_display_name, p_pin)` sem coleta de dados pessoais sensíveis.
- `SEMPRE` manter `users.username` e `users.display_name` legíveis no Table Editor do Supabase e no painel `/#/admin/alunos`.
- `SEMPRE` armazenar `password_hash` via `bcrypt` (`pgcrypto` / `crypt()`), nunca PIN em texto plano no banco.

## Autenticação, Sessão & Rate Limit (`DIRETRIZ`)

- `SEMPRE` autenticar via RPC `auth_login(p_username, p_pin)` validando bloqueio em `login_attempts(username)`.
- `SEMPRE` emitir token aleatório de 256 bits (`encode(gen_random_bytes(32), 'hex')`) em `user_sessions` com expiração (7 dias).
- `SEMPRE` exigir validação de sessão via `private_get_session_user(p_token)` em todas as RPCs autenticadas.
- `SEMPRE` restringir `admin_*` RPCs a `role = 'ADMIN'`, incluindo `admin_reset_student_pin` e `admin_toggle_student_active`.

## RLS, Controle de Acesso & Anti-Cola (`DIRETRIZ`)

- `SEMPRE` ativar `ENABLE ROW LEVEL SECURITY` em **todas** as 13 tabelas `public.*` sem políticas permissivas para `anon`.
- `SEMPRE` validar acesso ao eixo no servidor via `student_can_access_axis(p_user_id, p_axis_id)` (eixo publicado + inscrição em `axis_enrollments`).
- `NUNCA` enviar `question_options.is_correct` ao navegador em `student_start_attempt` ou antes do permitido por `feedback_policy` (`IMMEDIATE` | `AFTER_SUBMIT` | `AFTER_DEADLINE`).
- `SEMPRE` executar correção oficial e gravação de `attempt_answers.is_correct` e `attempts.score` dentro do PostgreSQL em `student_submit_attempt`.

## Independência & White-Label (`DIRETRIZ`)

- `NUNCA` incluir nomes de empresas, instituições de ensino, colaboradores, códigos internos reais, documentos proprietários ou caminhos locais de máquina no código-fonte, testes, scripts SQL, regras ou histórico do Git.

## Segredos & Variáveis de Ambiente (`DIRETRIZ`)

- Variáveis permitidas apenas por nome (`NUNCA` ler/transcrever valores de `.env*`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_STORAGE_BUCKET`, `VITE_BASE_PATH`.
- `NUNCA` commitar `.env`, `.env.local`, chaves `service_role`, senhas ou tokens no Git; manter `.env*` no `.gitignore`.
- `SEMPRE` configurar secrets no GitHub Actions apenas com URL pública e `ANON_KEY` (nunca `service_role` no bundle Vite).

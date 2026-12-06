# Banco de Dados Supabase — Sala do Templo (`time-chamber`)

Os scripts SQL desta pasta configuram todo o schema (13 tabelas), RLS, funções RPC `SECURITY DEFINER`, bucket de imagens e dados iniciais sem exigir Supabase CLI.

## Opção A — Script Único (Mais rápido)

1. Abra o painel do seu projeto no **Supabase** -> **SQL Editor** -> **New query**.
2. Copie todo o conteúdo de [full_setup.sql](./full_setup.sql) e execute (**Run**).

## Opção B — Passo a passo (Modular)

Execute no **SQL Editor** exatamente nesta ordem:

1. `supabase/migrations/001_schema.sql` — Extensão `pgcrypto`, 6 enums, 13 tabelas, índices e triggers.
2. `supabase/migrations/002_auth_and_rls.sql` — Ativação de RLS em todas as tabelas e RPCs de autenticação (`auth_login`, `auth_me`, `auth_logout`, `auth_change_password`, `admin_reset_student_pin`).
3. `supabase/migrations/003_domain_rpcs.sql` — Autorização por Eixo (`student_can_access_axis`) e RPCs do Estudante e do Administrador (incluindo `admin_create_student`).
4. `supabase/migrations/004_storage.sql` — Bucket `question-images` e políticas de acesso.
5. `supabase/seed.sql` — Conta inicial `admin` e 2 Eixos de Conhecimento de exemplo.

## Primeiro Acesso e Conferência

- **Login inicial do Administrador**:
  - Usuário: `admin`
  - PIN inicial: `123456` (**altere imediatamente** após entrar no painel).
- **Cadastro de Estudantes**:
  - Realizado exclusivamente pelo administrador em `/#/admin/alunos` (`username` + nome + PIN inicial, sem coleta de e-mail, CPF ou telefone).
- **Conferência no Table Editor**:
  - Tabela `public.users`: exibe `username` e `display_name`, sem nenhuma coluna de e-mail, CPF ou telefone.
  - Todas as 13 tabelas mostram **RLS enabled** sem acesso direto via `anon`.

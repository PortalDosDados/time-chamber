-- =============================================================================
-- Sala do Templo (time-chamber) — 001_schema.sql
-- Estrutura relacional orientada a Eixos de Conhecimento (LGPD-friendly)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Enums de Dominio (7 enums)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('ADMIN', 'STUDENT');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'question_type') THEN
    CREATE TYPE public.question_type AS ENUM ('MULTIPLE_CHOICE', 'TRUE_FALSE');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'activity_mode') THEN
    CREATE TYPE public.activity_mode AS ENUM ('PRACTICE', 'GRADED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'grade_policy') THEN
    CREATE TYPE public.grade_policy AS ENUM ('HIGHEST', 'LATEST');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'feedback_policy') THEN
    CREATE TYPE public.feedback_policy AS ENUM ('IMMEDIATE', 'AFTER_SUBMIT', 'AFTER_DEADLINE');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'attempt_status') THEN
    CREATE TYPE public.attempt_status AS ENUM ('IN_PROGRESS', 'SUBMITTED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'review_session_status') THEN
    CREATE TYPE public.review_session_status AS ENUM ('IN_PROGRESS', 'COMPLETED');
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- Tabelas (15 tabelas)
-- -----------------------------------------------------------------------------

-- 1. Usuarios (username unico em minusculas + hash bcrypt do PIN, sem PII)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role public.user_role NOT NULL DEFAULT 'STUDENT',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_users_username_format CHECK (
    username = lower(username) AND username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'
  )
);

-- 2. Sessoes autenticadas (token 256-bit com expiracao de 7 dias)
CREATE TABLE IF NOT EXISTS public.user_sessions (
  token TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Controle de tentativas de login (rate limit anti brute-force)
CREATE TABLE IF NOT EXISTS public.login_attempts (
  username TEXT PRIMARY KEY,
  failed_count INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Eixos de Conhecimento (corte padrao 7.0)
CREATE TABLE IF NOT EXISTS public.knowledge_axes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  passing_grade NUMERIC(4,2) NOT NULL DEFAULT 7.0,
  published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Inscricao livre de alunos nos Eixos de Conhecimento publicados
CREATE TABLE IF NOT EXISTS public.axis_enrollments (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  axis_id UUID NOT NULL REFERENCES public.knowledge_axes(id) ON DELETE CASCADE,
  show_in_ranking BOOLEAN NOT NULL DEFAULT FALSE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, axis_id)
);

-- 6. Arvore hierarquica de Topicos e Subtopicos dentro do Eixo
CREATE TABLE IF NOT EXISTS public.topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  axis_id UUID NOT NULL REFERENCES public.knowledge_axes(id) ON DELETE CASCADE,
  parent_topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  code TEXT,
  name TEXT NOT NULL,
  order_index INT NOT NULL DEFAULT 0
);

-- 7. Banco de Questoes do Eixo
CREATE TABLE IF NOT EXISTS public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  axis_id UUID NOT NULL REFERENCES public.knowledge_axes(id) ON DELETE CASCADE,
  type public.question_type NOT NULL,
  prompt_markdown TEXT NOT NULL,
  image_url TEXT,
  explanation_markdown TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Alternativas das Questoes
CREATE TABLE IF NOT EXISTS public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  order_index INT NOT NULL DEFAULT 0
);

-- 9. Associacao N:N entre Questoes e Topicos
CREATE TABLE IF NOT EXISTS public.question_topics (
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  PRIMARY KEY (question_id, topic_id)
);

-- 10. Atividades (Treino ou Avaliativa)
CREATE TABLE IF NOT EXISTS public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  axis_id UUID NOT NULL REFERENCES public.knowledge_axes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  mode public.activity_mode NOT NULL DEFAULT 'PRACTICE',
  max_attempts INT,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  grade_policy public.grade_policy NOT NULL DEFAULT 'HIGHEST',
  feedback_policy public.feedback_policy NOT NULL DEFAULT 'IMMEDIATE',
  shuffle_questions BOOLEAN NOT NULL DEFAULT TRUE,
  shuffle_options BOOLEAN NOT NULL DEFAULT TRUE,
  published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Questoes selecionadas na Atividade
CREATE TABLE IF NOT EXISTS public.activity_questions (
  activity_id UUID NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  order_index INT NOT NULL DEFAULT 0,
  PRIMARY KEY (activity_id, question_id)
);

-- 12. Tentativas dos Alunos
CREATE TABLE IF NOT EXISTS public.attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id UUID NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL,
  status public.attempt_status NOT NULL DEFAULT 'IN_PROGRESS',
  question_order JSONB NOT NULL,
  option_orders JSONB NOT NULL,
  score NUMERIC(4,2),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  UNIQUE (activity_id, user_id, attempt_number)
);

-- 13. Respostas individuais por Tentativa
CREATE TABLE IF NOT EXISTS public.attempt_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_id UUID REFERENCES public.question_options(id) ON DELETE SET NULL,
  is_correct BOOLEAN,
  UNIQUE (attempt_id, question_id)
);

-- 14. Sessoes de Revisao Guiada de Pontos Fracos
CREATE TABLE IF NOT EXISTS public.review_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  axis_id UUID NOT NULL REFERENCES public.knowledge_axes(id) ON DELETE CASCADE,
  status public.review_session_status NOT NULL DEFAULT 'IN_PROGRESS',
  question_order JSONB NOT NULL,
  option_orders JSONB NOT NULL,
  question_count INT NOT NULL DEFAULT 0,
  correct_count INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- 15. Respostas individuais por Sessao de Revisao Guiada
CREATE TABLE IF NOT EXISTS public.review_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.review_sessions(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_id UUID REFERENCES public.question_options(id) ON DELETE SET NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, question_id)
);

-- -----------------------------------------------------------------------------
-- Indices para consultas frequentes e FKs
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON public.user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at ON public.user_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_axis_enrollments_axis_id ON public.axis_enrollments(axis_id);
CREATE INDEX IF NOT EXISTS idx_topics_axis_id ON public.topics(axis_id);
CREATE INDEX IF NOT EXISTS idx_topics_parent_topic_id ON public.topics(parent_topic_id);
CREATE INDEX IF NOT EXISTS idx_questions_axis_id ON public.questions(axis_id);
CREATE INDEX IF NOT EXISTS idx_question_options_question_id ON public.question_options(question_id);
CREATE INDEX IF NOT EXISTS idx_question_topics_topic_id ON public.question_topics(topic_id);
CREATE INDEX IF NOT EXISTS idx_activities_axis_id ON public.activities(axis_id);
CREATE INDEX IF NOT EXISTS idx_activity_questions_question_id ON public.activity_questions(question_id);
CREATE INDEX IF NOT EXISTS idx_attempts_activity_user ON public.attempts(activity_id, user_id);
CREATE INDEX IF NOT EXISTS idx_attempts_user_id ON public.attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_attempt_answers_attempt_id ON public.attempt_answers(attempt_id);
CREATE INDEX IF NOT EXISTS idx_attempt_answers_question_id ON public.attempt_answers(question_id);
CREATE INDEX IF NOT EXISTS idx_review_sessions_user_axis ON public.review_sessions(user_id, axis_id);
CREATE INDEX IF NOT EXISTS idx_review_sessions_user_completed ON public.review_sessions(user_id, completed_at);
CREATE INDEX IF NOT EXISTS idx_review_answers_session_id ON public.review_answers(session_id);
CREATE INDEX IF NOT EXISTS idx_review_answers_question_id ON public.review_answers(question_id);

-- -----------------------------------------------------------------------------
-- Triggers de atualizacao automatica de updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.private_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions
AS $fn$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.private_set_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.private_set_updated_at();

DROP TRIGGER IF EXISTS trg_login_attempts_updated_at ON public.login_attempts;
CREATE TRIGGER trg_login_attempts_updated_at
  BEFORE UPDATE ON public.login_attempts
  FOR EACH ROW
  EXECUTE FUNCTION public.private_set_updated_at();

DROP TRIGGER IF EXISTS trg_knowledge_axes_updated_at ON public.knowledge_axes;
CREATE TRIGGER trg_knowledge_axes_updated_at
  BEFORE UPDATE ON public.knowledge_axes
  FOR EACH ROW
  EXECUTE FUNCTION public.private_set_updated_at();

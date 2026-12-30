-- =============================================================================
-- Sala do Templo (time-chamber) — full_setup.sql (gerado dos 5 scripts)
-- =============================================================================

-- >>> supabase\migrations\001_schema.sql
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

-- >>> supabase\migrations\002_auth_and_rls.sql
-- =============================================================================
-- Sala do Templo (time-chamber) — 002_auth_and_rls.sql
-- RLS restritivo em todas as 15 tabelas + autenticacao via RPC (sem auto-cadastro)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Ativar RLS em TODAS as 15 tabelas public.* sem politicas permissivas para anon
-- -----------------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_axes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.axis_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_answers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- -----------------------------------------------------------------------------
-- Funcoes auxiliares internas (nao expostas como RPC publica)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.private_get_session_user(p_token TEXT)
RETURNS public.users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Token de sessão ausente.';
  END IF;

  SELECT u.*
  INTO v_user
  FROM public.user_sessions s
  JOIN public.users u ON u.id = s.user_id
  WHERE s.token = trim(p_token)
    AND s.expires_at > now()
    AND u.active = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_EXPIRED: Sessão inválida ou expirada.';
  END IF;

  RETURN v_user;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_require_admin(p_token TEXT)
RETURNS public.users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  v_user := public.private_get_session_user(p_token);

  IF v_user.role <> 'ADMIN' THEN
    RAISE EXCEPTION 'FORBIDDEN: Acesso restrito ao administrador.';
  END IF;

  RETURN v_user;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_require_student(p_token TEXT)
RETURNS public.users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  v_user := public.private_get_session_user(p_token);

  IF v_user.role <> 'STUDENT' THEN
    RAISE EXCEPTION 'FORBIDDEN: Acesso exclusivo para conta de estudante.';
  END IF;

  RETURN v_user;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_generate_pin(p_length INT DEFAULT 6)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_pin TEXT := '';
  v_bytes BYTEA;
  v_idx INT;
  v_len INT := GREATEST(COALESCE(p_length, 6), 4);
BEGIN
  v_bytes := extensions.gen_random_bytes(v_len);
  FOR v_idx IN 0..(v_len - 1) LOOP
    v_pin := v_pin || (get_byte(v_bytes, v_idx) % 10)::TEXT;
  END LOOP;
  RETURN v_pin;
END;
$fn$;

REVOKE ALL ON FUNCTION public.private_get_session_user(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_require_admin(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_require_student(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_generate_pin(INT) FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- RPCs Publicas / Autenticadas de Acesso
-- -----------------------------------------------------------------------------

-- 1. Login unico (Nome de usuario + PIN) com rate limit em login_attempts
CREATE OR REPLACE FUNCTION public.auth_login(p_username TEXT, p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_username TEXT := lower(trim(COALESCE(p_username, '')));
  v_pin TEXT := trim(COALESCE(p_pin, ''));
  v_attempt public.login_attempts%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_token TEXT;
  v_new_failed INT;
BEGIN
  IF length(v_username) = 0 OR length(v_pin) = 0 THEN
    RAISE EXCEPTION 'INVALID_CREDENTIALS: Informe o nome de usuário e o PIN.';
  END IF;

  SELECT *
  INTO v_attempt
  FROM public.login_attempts
  WHERE username = v_username;

  IF FOUND AND v_attempt.locked_until IS NOT NULL AND v_attempt.locked_until > now() THEN
    RAISE EXCEPTION 'RATE_LIMITED: Muitas tentativas inválidas. Aguarde alguns minutos e tente novamente.';
  END IF;

  SELECT *
  INTO v_user
  FROM public.users
  WHERE lower(username) = v_username
  LIMIT 1;

  IF NOT FOUND
     OR v_user.active = FALSE
     OR extensions.crypt(v_pin, v_user.password_hash) <> v_user.password_hash THEN
    v_new_failed := COALESCE(v_attempt.failed_count, 0) + 1;

    INSERT INTO public.login_attempts (username, failed_count, locked_until)
    VALUES (
      v_username,
      v_new_failed,
      CASE WHEN v_new_failed >= 5 THEN now() + interval '15 minutes' ELSE NULL END
    )
    ON CONFLICT (username) DO UPDATE
    SET failed_count = CASE
          WHEN public.login_attempts.locked_until IS NOT NULL
               AND public.login_attempts.locked_until <= now() THEN 1
          ELSE public.login_attempts.failed_count + 1
        END,
        locked_until = CASE
          WHEN (
            CASE
              WHEN public.login_attempts.locked_until IS NOT NULL
                   AND public.login_attempts.locked_until <= now() THEN 1
              ELSE public.login_attempts.failed_count + 1
            END
          ) >= 5 THEN now() + interval '15 minutes'
          ELSE NULL
        END;

    RAISE EXCEPTION 'INVALID_CREDENTIALS: Nome de usuário ou PIN inválidos.';
  END IF;

  DELETE FROM public.login_attempts WHERE username = v_username;
  DELETE FROM public.user_sessions WHERE user_id = v_user.id AND expires_at <= now();

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  INSERT INTO public.user_sessions (token, user_id, expires_at)
  VALUES (v_token, v_user.id, now() + interval '7 days');

  RETURN jsonb_build_object(
    'token', v_token,
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'displayName', v_user.display_name,
      'role', v_user.role
    )
  );
END;
$fn$;

-- 2. Restaurar sessao atual
CREATE OR REPLACE FUNCTION public.auth_me(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  v_user := public.private_get_session_user(p_token);

  RETURN jsonb_build_object(
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'displayName', v_user.display_name,
      'role', v_user.role
    )
  );
END;
$fn$;

-- 3. Encerrar sessao
CREATE OR REPLACE FUNCTION public.auth_logout(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  IF p_token IS NOT NULL AND length(trim(p_token)) > 0 THEN
    DELETE FROM public.user_sessions WHERE token = trim(p_token);
  END IF;
  RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

-- 4. Trocar o proprio PIN logado
CREATE OR REPLACE FUNCTION public.auth_change_password(
  p_token TEXT,
  p_current_pin TEXT,
  p_new_pin TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_trimmed_new TEXT := trim(COALESCE(p_new_pin, ''));
BEGIN
  v_user := public.private_get_session_user(p_token);

  IF length(v_trimmed_new) < 4 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: O novo PIN deve ter pelo menos 4 caracteres.';
  END IF;

  IF extensions.crypt(trim(COALESCE(p_current_pin, '')), v_user.password_hash) <> v_user.password_hash THEN
    RAISE EXCEPTION 'INVALID_CREDENTIALS: PIN atual incorreto.';
  END IF;

  UPDATE public.users
  SET password_hash = extensions.crypt(v_trimmed_new, extensions.gen_salt('bf', 10))
  WHERE id = v_user.id;

  RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

-- 5. Reset de PIN de estudante pelo administrador
CREATE OR REPLACE FUNCTION public.admin_reset_student_pin(
  p_token TEXT,
  p_student_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_student public.users%ROWTYPE;
  v_temp_pin TEXT;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT *
  INTO v_student
  FROM public.users
  WHERE id = p_student_id
    AND role = 'STUDENT'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Estudante não encontrado.';
  END IF;

  v_temp_pin := public.private_generate_pin(6);

  UPDATE public.users
  SET password_hash = extensions.crypt(v_temp_pin, extensions.gen_salt('bf', 10))
  WHERE id = v_student.id;

  DELETE FROM public.login_attempts WHERE username = lower(v_student.username);
  DELETE FROM public.user_sessions WHERE user_id = v_student.id;

  RETURN jsonb_build_object(
    'id', v_student.id,
    'username', v_student.username,
    'displayName', v_student.display_name,
    'tempPin', v_temp_pin
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.auth_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_me(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_change_password(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_student_pin(TEXT, UUID) TO anon, authenticated;

-- >>> supabase\migrations\003_domain_rpcs.sql
-- =============================================================================
-- Sala do Templo (time-chamber) — 003_domain_rpcs.sql
-- Autorizacao de Eixos de Conhecimento, RPCs do Estudante e do Administrador
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Autorizacao de Eixo e Funcoes Auxiliares Internas
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.student_can_access_axis(p_user_id UUID, p_axis_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  IF p_user_id IS NULL OR p_axis_id IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.knowledge_axes ka
    JOIN public.axis_enrollments ae
      ON ae.axis_id = ka.id
     AND ae.user_id = p_user_id
    WHERE ka.id = p_axis_id
      AND ka.published = TRUE
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_resolve_activity_grade(
  p_user_id UUID,
  p_activity_id UUID,
  p_grade_policy public.grade_policy
)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_grade NUMERIC(4,2);
BEGIN
  IF p_grade_policy = 'LATEST' THEN
    SELECT a.score
    INTO v_grade
    FROM public.attempts a
    WHERE a.user_id = p_user_id
      AND a.activity_id = p_activity_id
      AND a.status = 'SUBMITTED'
      AND a.score IS NOT NULL
    ORDER BY a.submitted_at DESC NULLS LAST, a.attempt_number DESC
    LIMIT 1;
  ELSE
    SELECT MAX(a.score)
    INTO v_grade
    FROM public.attempts a
    WHERE a.user_id = p_user_id
      AND a.activity_id = p_activity_id
      AND a.status = 'SUBMITTED'
      AND a.score IS NOT NULL;
  END IF;

  RETURN v_grade;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_can_show_feedback(
  p_feedback_policy public.feedback_policy,
  p_ends_at TIMESTAMPTZ,
  p_status public.attempt_status
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  IF p_status <> 'SUBMITTED' THEN
    RETURN p_feedback_policy = 'IMMEDIATE';
  END IF;

  IF p_feedback_policy IN ('IMMEDIATE', 'AFTER_SUBMIT') THEN
    RETURN TRUE;
  END IF;

  RETURN p_ends_at IS NULL OR now() >= p_ends_at;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_shuffle_uuid_array(p_items UUID[], p_shuffle BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_result JSONB;
BEGIN
  IF p_items IS NULL OR array_length(p_items, 1) IS NULL THEN
    RETURN '[]'::JSONB;
  END IF;

  IF p_shuffle THEN
    SELECT jsonb_agg(item_id ORDER BY random())
    INTO v_result
    FROM unnest(p_items) AS item_id;
  ELSE
    SELECT jsonb_agg(item_id ORDER BY ord)
    INTO v_result
    FROM unnest(p_items) WITH ORDINALITY AS t(item_id, ord);
  END IF;

  RETURN COALESCE(v_result, '[]'::JSONB);
END;
$fn$;

REVOKE ALL ON FUNCTION public.student_can_access_axis(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_resolve_activity_grade(UUID, UUID, public.grade_policy) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_can_show_feedback(public.feedback_policy, TIMESTAMPTZ, public.attempt_status) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_shuffle_uuid_array(UUID[], BOOLEAN) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.private_compute_student_gamification(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_completed_attempts INT := 0;
  v_completed_reviews INT := 0;
  v_attempt_answers_count INT := 0;
  v_attempt_correct_count INT := 0;
  v_review_answers_count INT := 0;
  v_review_correct_count INT := 0;
  v_total_xp INT := 0;
  v_level INT := 1;
  v_best_streak INT := 0;
  v_current_streak INT := 0;
  v_studied_today BOOLEAN := FALSE;
  v_last_study_at TIMESTAMPTZ := NULL;
BEGIN
  SELECT
    COUNT(DISTINCT atp.id),
    COUNT(aa.id),
    COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)
  INTO v_completed_attempts, v_attempt_answers_count, v_attempt_correct_count
  FROM public.attempts atp
  LEFT JOIN public.attempt_answers aa ON aa.attempt_id = atp.id
  WHERE atp.user_id = p_user_id
    AND atp.status = 'SUBMITTED';

  SELECT
    COUNT(DISTINCT rs.id),
    COUNT(ra.id),
    COUNT(ra.id) FILTER (WHERE ra.is_correct = TRUE)
  INTO v_completed_reviews, v_review_answers_count, v_review_correct_count
  FROM public.review_sessions rs
  LEFT JOIN public.review_answers ra ON ra.session_id = rs.id
  WHERE rs.user_id = p_user_id
    AND rs.status = 'COMPLETED'
    AND EXISTS (
      SELECT 1
      FROM public.review_answers ra2
      WHERE ra2.session_id = rs.id
    );

  v_total_xp :=
    (COALESCE(v_completed_attempts, 0) * 25) +
    (COALESCE(v_attempt_answers_count, 0) * 5) +
    (COALESCE(v_attempt_correct_count, 0) * 10) +
    (COALESCE(v_completed_reviews, 0) * 15) +
    (COALESCE(v_review_answers_count, 0) * 3) +
    (COALESCE(v_review_correct_count, 0) * 10);

  v_level := FLOOR(v_total_xp::NUMERIC / 200.0)::INT + 1;

  WITH study_days AS (
    SELECT DISTINCT (atp.submitted_at AT TIME ZONE 'America/Sao_Paulo')::DATE AS study_date
    FROM public.attempts atp
    WHERE atp.user_id = p_user_id
      AND atp.status = 'SUBMITTED'
      AND atp.submitted_at IS NOT NULL
    UNION
    SELECT DISTINCT (rs.completed_at AT TIME ZONE 'America/Sao_Paulo')::DATE AS study_date
    FROM public.review_sessions rs
    WHERE rs.user_id = p_user_id
      AND rs.status = 'COMPLETED'
      AND rs.completed_at IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.review_answers ra
        WHERE ra.session_id = rs.id
      )
  ),
  numbered AS (
    SELECT
      study_date,
      (study_date - (ROW_NUMBER() OVER (ORDER BY study_date))::INT) AS grp
    FROM study_days
  ),
  streaks AS (
    SELECT
      MAX(study_date) AS end_date,
      COUNT(*)::INT AS len
    FROM numbered
    GROUP BY grp
  )
  SELECT
    COALESCE((SELECT MAX(len) FROM streaks), 0),
    COALESCE((
      SELECT len
      FROM streaks
      WHERE end_date >= ((now() AT TIME ZONE 'America/Sao_Paulo')::DATE - 1)
      ORDER BY end_date DESC
      LIMIT 1
    ), 0),
    EXISTS (
      SELECT 1
      FROM study_days
      WHERE study_date = (now() AT TIME ZONE 'America/Sao_Paulo')::DATE
    )
  INTO v_best_streak, v_current_streak, v_studied_today;

  SELECT MAX(ts)
  INTO v_last_study_at
  FROM (
    SELECT MAX(submitted_at) AS ts
    FROM public.attempts
    WHERE user_id = p_user_id
      AND status = 'SUBMITTED'
    UNION ALL
    SELECT MAX(rs.completed_at) AS ts
    FROM public.review_sessions rs
    WHERE rs.user_id = p_user_id
      AND rs.status = 'COMPLETED'
      AND EXISTS (
        SELECT 1
        FROM public.review_answers ra
        WHERE ra.session_id = rs.id
      )
  ) t;

  RETURN jsonb_build_object(
    'totalXp', v_total_xp,
    'level', v_level,
    'currentStreak', v_current_streak,
    'bestStreak', v_best_streak,
    'studiedToday', v_studied_today,
    'lastStudyAt', v_last_study_at,
    'completedAttempts', COALESCE(v_completed_attempts, 0),
    'completedReviews', COALESCE(v_completed_reviews, 0),
    'totalCorrectAnswers', COALESCE(v_attempt_correct_count, 0) + COALESCE(v_review_correct_count, 0)
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_compute_axis_xp(
  p_user_id UUID,
  p_axis_id UUID,
  p_since TIMESTAMPTZ DEFAULT NULL
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_completed_attempts INT := 0;
  v_attempt_answers_count INT := 0;
  v_attempt_correct_count INT := 0;
  v_completed_reviews INT := 0;
  v_review_answers_count INT := 0;
  v_review_correct_count INT := 0;
BEGIN
  SELECT
    COUNT(DISTINCT atp.id),
    COUNT(aa.id),
    COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)
  INTO v_completed_attempts, v_attempt_answers_count, v_attempt_correct_count
  FROM public.attempts atp
  JOIN public.activities act ON act.id = atp.activity_id
  LEFT JOIN public.attempt_answers aa ON aa.attempt_id = atp.id
  WHERE atp.user_id = p_user_id
    AND act.axis_id = p_axis_id
    AND atp.status = 'SUBMITTED'
    AND (p_since IS NULL OR atp.submitted_at >= p_since);

  SELECT
    COUNT(DISTINCT rs.id),
    COUNT(ra.id),
    COUNT(ra.id) FILTER (WHERE ra.is_correct = TRUE)
  INTO v_completed_reviews, v_review_answers_count, v_review_correct_count
  FROM public.review_sessions rs
  LEFT JOIN public.review_answers ra ON ra.session_id = rs.id
  WHERE rs.user_id = p_user_id
    AND rs.axis_id = p_axis_id
    AND rs.status = 'COMPLETED'
    AND (p_since IS NULL OR rs.completed_at >= p_since)
    AND EXISTS (
      SELECT 1
      FROM public.review_answers ra2
      WHERE ra2.session_id = rs.id
    );

  RETURN
    (COALESCE(v_completed_attempts, 0) * 25) +
    (COALESCE(v_attempt_answers_count, 0) * 5) +
    (COALESCE(v_attempt_correct_count, 0) * 10) +
    (COALESCE(v_completed_reviews, 0) * 15) +
    (COALESCE(v_review_answers_count, 0) * 3) +
    (COALESCE(v_review_correct_count, 0) * 10);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.private_get_attempt_immediate_feedback(p_attempt_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_mode public.activity_mode;
  v_feedback_policy public.feedback_policy;
  v_feedback JSONB;
BEGIN
  IF p_attempt_id IS NULL THEN
    RETURN '{}'::JSONB;
  END IF;

  SELECT act.mode, act.feedback_policy
  INTO v_mode, v_feedback_policy
  FROM public.attempts atp
  JOIN public.activities act ON act.id = atp.activity_id
  WHERE atp.id = p_attempt_id;

  IF NOT FOUND OR v_mode <> 'PRACTICE' OR v_feedback_policy <> 'IMMEDIATE' THEN
    RETURN '{}'::JSONB;
  END IF;

  SELECT COALESCE(
    jsonb_object_agg(
      aa.question_id::TEXT,
      jsonb_build_object(
        'isCorrect', COALESCE(
          (
            SELECT qo.is_correct
            FROM public.question_options qo
            WHERE qo.id = aa.selected_option_id
              AND qo.question_id = aa.question_id
          ),
          FALSE
        ),
        'correctOptionId', (
          SELECT qo.id
          FROM public.question_options qo
          WHERE qo.question_id = aa.question_id
            AND qo.is_correct = TRUE
          LIMIT 1
        ),
        'explanationMarkdown', q.explanation_markdown
      )
    ),
    '{}'::JSONB
  )
  INTO v_feedback
  FROM public.attempt_answers aa
  JOIN public.questions q ON q.id = aa.question_id
  WHERE aa.attempt_id = p_attempt_id
    AND aa.selected_option_id IS NOT NULL;

  RETURN COALESCE(v_feedback, '{}'::JSONB);
END;
$fn$;

REVOKE ALL ON FUNCTION public.private_compute_student_gamification(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_compute_axis_xp(UUID, UUID, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.private_get_attempt_immediate_feedback(UUID) FROM PUBLIC;

-- =============================================================================
-- RPCs DO ESTUDANTE
-- =============================================================================

-- 1. Dashboard do estudante: eixos inscritos, catalogo disponivel e pendencias
CREATE OR REPLACE FUNCTION public.student_get_dashboard(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_enrolled_axes JSONB;
  v_available_axes JSONB;
  v_pending JSONB;
BEGIN
  v_user := public.private_require_student(p_token);

  WITH my_axes AS (
    SELECT ka.*, ae.enrolled_at
    FROM public.knowledge_axes ka
    JOIN public.axis_enrollments ae ON ae.axis_id = ka.id
    WHERE ae.user_id = v_user.id
      AND ka.published = TRUE
  ),
  axis_stats AS (
    SELECT
      ma.id AS axis_id,
      COUNT(act.id) FILTER (WHERE act.mode = 'GRADED' AND act.published = TRUE) AS total_graded,
      COUNT(act.id) FILTER (
        WHERE act.mode = 'GRADED'
          AND act.published = TRUE
          AND public.private_resolve_activity_grade(v_user.id, act.id, act.grade_policy) IS NOT NULL
      ) AS completed_graded,
      ROUND(
        AVG(public.private_resolve_activity_grade(v_user.id, act.id, act.grade_policy))
          FILTER (WHERE act.mode = 'GRADED' AND act.published = TRUE),
        2
      ) AS average_grade,
      COUNT(act.id) FILTER (
        WHERE act.published = TRUE
          AND (act.starts_at IS NULL OR now() >= act.starts_at)
          AND (act.ends_at IS NULL OR now() <= act.ends_at)
          AND EXISTS (
            SELECT 1
            FROM public.activity_questions aq
            WHERE aq.activity_id = act.id
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.attempts atp
            WHERE atp.activity_id = act.id
              AND atp.user_id = v_user.id
              AND atp.status = 'SUBMITTED'
          )
      ) AS pending_count
    FROM my_axes ma
    LEFT JOIN public.activities act ON act.axis_id = ma.id
    GROUP BY ma.id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ma.id,
        'code', ma.code,
        'name', ma.name,
        'description', ma.description,
        'passingGrade', ma.passing_grade,
        'enrolledAt', ma.enrolled_at,
        'average', ast.average_grade,
        'isPassing', CASE
          WHEN ast.average_grade IS NULL THEN NULL
          ELSE ast.average_grade >= ma.passing_grade
        END,
        'totalGradedActivities', COALESCE(ast.total_graded, 0),
        'completedGradedActivities', COALESCE(ast.completed_graded, 0),
        'pendingCount', COALESCE(ast.pending_count, 0),
        'answeredQuestionsCount', (
          SELECT COUNT(aa.id)
          FROM public.attempt_answers aa
          JOIN public.attempts atp ON atp.id = aa.attempt_id AND atp.status = 'SUBMITTED'
          JOIN public.questions q ON q.id = aa.question_id AND q.axis_id = ma.id
          WHERE atp.user_id = v_user.id
        ),
        'topicMasteryPct', (
          SELECT CASE
            WHEN COUNT(aa.id) = 0 THEN NULL
            ELSE ROUND(
              (COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)::NUMERIC / COUNT(aa.id)::NUMERIC) * 100.0,
              1
            )
          END
          FROM public.attempt_answers aa
          JOIN public.attempts atp ON atp.id = aa.attempt_id AND atp.status = 'SUBMITTED'
          JOIN public.questions q ON q.id = aa.question_id AND q.axis_id = ma.id
          WHERE atp.user_id = v_user.id
        )
      )
      ORDER BY COALESCE(ma.code, ''), ma.name
    ),
    '[]'::JSONB
  )
  INTO v_enrolled_axes
  FROM my_axes ma
  LEFT JOIN axis_stats ast ON ast.axis_id = ma.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ka.id,
        'code', ka.code,
        'name', ka.name,
        'description', ka.description,
        'passingGrade', ka.passing_grade,
        'topicCount', (SELECT COUNT(*) FROM public.topics t WHERE t.axis_id = ka.id),
        'activityCount', (
          SELECT COUNT(*) FROM public.activities act
          WHERE act.axis_id = ka.id AND act.published = TRUE
        ),
        'enrolledCount', (SELECT COUNT(*) FROM public.axis_enrollments ae WHERE ae.axis_id = ka.id)
      )
      ORDER BY COALESCE(ka.code, ''), ka.name
    ),
    '[]'::JSONB
  )
  INTO v_available_axes
  FROM public.knowledge_axes ka
  WHERE ka.published = TRUE
    AND NOT EXISTS (
      SELECT 1
      FROM public.axis_enrollments ae
      WHERE ae.axis_id = ka.id
        AND ae.user_id = v_user.id
    );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', act.id,
        'axisId', act.axis_id,
        'axisName', ka.name,
        'title', act.title,
        'mode', act.mode,
        'endsAt', act.ends_at,
        'maxAttempts', act.max_attempts
      )
      ORDER BY act.ends_at ASC NULLS LAST, act.created_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_pending
  FROM public.activities act
  JOIN public.knowledge_axes ka ON ka.id = act.axis_id
  WHERE act.published = TRUE
    AND public.student_can_access_axis(v_user.id, act.axis_id) = TRUE
    AND (act.starts_at IS NULL OR now() >= act.starts_at)
    AND (act.ends_at IS NULL OR now() <= act.ends_at)
    AND EXISTS (
      SELECT 1
      FROM public.activity_questions aq
      WHERE aq.activity_id = act.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.attempts atp
      WHERE atp.activity_id = act.id
        AND atp.user_id = v_user.id
        AND atp.status = 'SUBMITTED'
    );

  RETURN jsonb_build_object(
    'enrolledAxes', v_enrolled_axes,
    'availableAxes', v_available_axes,
    'pendingActivities', v_pending,
    'gamification', public.private_compute_student_gamification(v_user.id)
  );
END;
$fn$;

-- 2. Inscricao livre em Eixo de Conhecimento publicado
CREATE OR REPLACE FUNCTION public.student_enroll_axis(
  p_token TEXT,
  p_axis_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_axis public.knowledge_axes%ROWTYPE;
BEGIN
  v_user := public.private_require_student(p_token);

  SELECT *
  INTO v_axis
  FROM public.knowledge_axes
  WHERE id = p_axis_id
    AND published = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado ou indisponível.';
  END IF;

  INSERT INTO public.axis_enrollments (user_id, axis_id)
  VALUES (v_user.id, v_axis.id)
  ON CONFLICT (user_id, axis_id) DO NOTHING;

  RETURN jsonb_build_object('ok', TRUE, 'axisId', v_axis.id);
END;
$fn$;

-- 3. Sair de um Eixo de Conhecimento
CREATE OR REPLACE FUNCTION public.student_unenroll_axis(
  p_token TEXT,
  p_axis_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  v_user := public.private_require_student(p_token);

  DELETE FROM public.axis_enrollments
  WHERE user_id = v_user.id
    AND axis_id = p_axis_id;

  RETURN jsonb_build_object('ok', TRUE, 'axisId', p_axis_id);
END;
$fn$;

-- 4. Detalhes do Eixo para o estudante inscrito
CREATE OR REPLACE FUNCTION public.student_get_axis_detail(
  p_token TEXT,
  p_axis_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_axis public.knowledge_axes%ROWTYPE;
  v_activities JSONB;
  v_average NUMERIC(4,2);
  v_show_in_ranking BOOLEAN := FALSE;
  v_topic_progress JSONB;
  v_weak_questions_count INT := 0;
BEGIN
  v_user := public.private_require_student(p_token);

  IF NOT public.student_can_access_axis(v_user.id, p_axis_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Inscreva-se neste Eixo de Conhecimento para acessá-lo.';
  END IF;

  SELECT COALESCE(ae.show_in_ranking, FALSE)
  INTO v_show_in_ranking
  FROM public.axis_enrollments ae
  WHERE ae.user_id = v_user.id
    AND ae.axis_id = p_axis_id
  LIMIT 1;

  SELECT *
  INTO v_axis
  FROM public.knowledge_axes
  WHERE id = p_axis_id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado.';
  END IF;

  SELECT ROUND(
    AVG(public.private_resolve_activity_grade(v_user.id, act.id, act.grade_policy)),
    2
  )
  INTO v_average
  FROM public.activities act
  WHERE act.axis_id = p_axis_id
    AND act.published = TRUE
    AND act.mode = 'GRADED';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', act.id,
        'title', act.title,
        'description', act.description,
        'mode', act.mode,
        'maxAttempts', act.max_attempts,
        'startsAt', act.starts_at,
        'endsAt', act.ends_at,
        'gradePolicy', act.grade_policy,
        'feedbackPolicy', act.feedback_policy,
        'questionCount', (
          SELECT COUNT(*) FROM public.activity_questions aq WHERE aq.activity_id = act.id
        ),
        'resolvedGrade', public.private_resolve_activity_grade(v_user.id, act.id, act.grade_policy),
        'inProgressAttemptId', (
          SELECT atp.id
          FROM public.attempts atp
          WHERE atp.activity_id = act.id
            AND atp.user_id = v_user.id
            AND atp.status = 'IN_PROGRESS'
          ORDER BY atp.attempt_number DESC
          LIMIT 1
        ),
        'attempts', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', atp.id,
                'attemptNumber', atp.attempt_number,
                'status', atp.status,
                'score', atp.score,
                'startedAt', atp.started_at,
                'submittedAt', atp.submitted_at,
                'canViewReview', public.private_can_show_feedback(
                  act.feedback_policy,
                  act.ends_at,
                  atp.status
                )
              )
              ORDER BY atp.attempt_number DESC
            )
            FROM public.attempts atp
            WHERE atp.activity_id = act.id
              AND atp.user_id = v_user.id
          ),
          '[]'::JSONB
        )
      )
      ORDER BY act.mode DESC, act.created_at ASC
    ),
    '[]'::JSONB
  )
  INTO v_activities
  FROM public.activities act
  WHERE act.axis_id = p_axis_id
    AND act.published = TRUE;

  WITH official_stats AS (
    SELECT
      qt.topic_id,
      COUNT(aa.id)::INT AS official_total,
      COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)::INT AS official_correct
    FROM public.question_topics qt
    JOIN public.questions q ON q.id = qt.question_id AND q.axis_id = p_axis_id
    JOIN public.attempt_answers aa ON aa.question_id = q.id
    JOIN public.attempts atp ON atp.id = aa.attempt_id
      AND atp.user_id = v_user.id
      AND atp.status = 'SUBMITTED'
    GROUP BY qt.topic_id
  ),
  review_stats AS (
    SELECT
      qt.topic_id,
      COUNT(ra.id)::INT AS review_total,
      COUNT(ra.id) FILTER (WHERE ra.is_correct = TRUE)::INT AS review_correct
    FROM public.question_topics qt
    JOIN public.questions q ON q.id = qt.question_id AND q.axis_id = p_axis_id
    JOIN public.review_answers ra ON ra.question_id = q.id
    JOIN public.review_sessions rs ON rs.id = ra.session_id
      AND rs.user_id = v_user.id
      AND rs.status = 'COMPLETED'
    GROUP BY qt.topic_id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'topicId', t.id,
        'parentTopicId', t.parent_topic_id,
        'code', t.code,
        'name', t.name,
        'orderIndex', t.order_index,
        'officialTotal', COALESCE(os.official_total, 0),
        'officialCorrect', COALESCE(os.official_correct, 0),
        'officialAccuracyPct', CASE
          WHEN COALESCE(os.official_total, 0) = 0 THEN NULL
          ELSE ROUND((os.official_correct::NUMERIC / os.official_total::NUMERIC) * 100.0, 1)
        END,
        'reviewTotal', COALESCE(rs.review_total, 0),
        'reviewCorrect', COALESCE(rs.review_correct, 0)
      )
      ORDER BY t.order_index, COALESCE(t.code, ''), t.name
    ),
    '[]'::JSONB
  )
  INTO v_topic_progress
  FROM public.topics t
  LEFT JOIN official_stats os ON os.topic_id = t.id
  LEFT JOIN review_stats rs ON rs.topic_id = t.id
  WHERE t.axis_id = p_axis_id;

  SELECT COUNT(*)::INT
  INTO v_weak_questions_count
  FROM public.questions q
  WHERE q.axis_id = p_axis_id
    AND EXISTS (SELECT 1 FROM public.question_options qo WHERE qo.question_id = q.id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.activity_questions aq
      JOIN public.activities act ON act.id = aq.activity_id
      WHERE aq.question_id = q.id
        AND act.published = TRUE
        AND act.mode = 'GRADED'
        AND act.feedback_policy = 'AFTER_DEADLINE'
        AND (act.ends_at IS NULL OR now() < act.ends_at)
    );

  RETURN jsonb_build_object(
    'axis', jsonb_build_object(
      'id', v_axis.id,
      'code', v_axis.code,
      'name', v_axis.name,
      'description', v_axis.description,
      'passingGrade', v_axis.passing_grade,
      'average', v_average,
      'isPassing', CASE
        WHEN v_average IS NULL THEN NULL
        ELSE v_average >= v_axis.passing_grade
      END
    ),
    'showInRanking', v_show_in_ranking,
    'topicProgress', v_topic_progress,
    'weakQuestionsCount', COALESCE(v_weak_questions_count, 0),
    'activities', v_activities
  );
END;
$fn$;

-- 5. Iniciar ou retomar tentativa (ANTI-COLA: nunca retorna gabarito)
CREATE OR REPLACE FUNCTION public.student_start_attempt(
  p_token TEXT,
  p_activity_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_activity public.activities%ROWTYPE;
  v_attempt public.attempts%ROWTYPE;
  v_question_ids UUID[];
  v_question_order JSONB;
  v_option_orders JSONB := '{}'::JSONB;
  v_qid UUID;
  v_opt_ids UUID[];
  v_submitted_count INT;
  v_next_number INT;
  v_questions_payload JSONB;
  v_saved_answers JSONB;
  v_immediate_feedback JSONB := '{}'::JSONB;
BEGIN
  v_user := public.private_require_student(p_token);

  SELECT *
  INTO v_activity
  FROM public.activities
  WHERE id = p_activity_id
    AND published = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Atividade não encontrada ou não publicada.';
  END IF;

  IF NOT public.student_can_access_axis(v_user.id, v_activity.axis_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Inscreva-se no Eixo de Conhecimento antes de iniciar esta atividade.';
  END IF;

  IF v_activity.starts_at IS NOT NULL AND now() < v_activity.starts_at THEN
    RAISE EXCEPTION 'ACTIVITY_NOT_STARTED: Esta atividade ainda não foi aberta.';
  END IF;

  SELECT *
  INTO v_attempt
  FROM public.attempts
  WHERE activity_id = v_activity.id
    AND user_id = v_user.id
    AND status = 'IN_PROGRESS'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF NOT FOUND THEN
    IF v_activity.ends_at IS NOT NULL AND now() > v_activity.ends_at THEN
      RAISE EXCEPTION 'ACTIVITY_CLOSED: O prazo desta atividade já foi encerrado.';
    END IF;

    SELECT COUNT(*)
    INTO v_submitted_count
    FROM public.attempts
    WHERE activity_id = v_activity.id
      AND user_id = v_user.id;

    IF v_activity.max_attempts IS NOT NULL AND v_submitted_count >= v_activity.max_attempts THEN
      RAISE EXCEPTION 'MAX_ATTEMPTS_REACHED: Limite máximo de tentativas atingido.';
    END IF;

    SELECT array_agg(aq.question_id ORDER BY aq.order_index, aq.question_id)
    INTO v_question_ids
    FROM public.activity_questions aq
    WHERE aq.activity_id = v_activity.id;

    IF v_question_ids IS NULL OR array_length(v_question_ids, 1) IS NULL THEN
      RAISE EXCEPTION 'EMPTY_ACTIVITY: Esta atividade ainda não possui questões cadastradas.';
    END IF;

    v_question_order := public.private_shuffle_uuid_array(
      v_question_ids,
      v_activity.shuffle_questions
    );

    FOREACH v_qid IN ARRAY v_question_ids LOOP
      SELECT array_agg(qo.id ORDER BY qo.order_index, qo.id)
      INTO v_opt_ids
      FROM public.question_options qo
      WHERE qo.question_id = v_qid;

      v_option_orders := v_option_orders || jsonb_build_object(
        v_qid::TEXT,
        public.private_shuffle_uuid_array(v_opt_ids, v_activity.shuffle_options)
      );
    END LOOP;

    SELECT COALESCE(MAX(attempt_number), 0) + 1
    INTO v_next_number
    FROM public.attempts
    WHERE activity_id = v_activity.id
      AND user_id = v_user.id;

    INSERT INTO public.attempts (
      activity_id,
      user_id,
      attempt_number,
      status,
      question_order,
      option_orders
    )
    VALUES (
      v_activity.id,
      v_user.id,
      v_next_number,
      'IN_PROGRESS',
      v_question_order,
      v_option_orders
    )
    RETURNING * INTO v_attempt;
  END IF;

  -- Monta questoes e opcoes SEM qualquer referencia a gabarito
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'type', q.type,
        'promptMarkdown', q.prompt_markdown,
        'imageUrl', q.image_url,
        'options', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', qo.id,
                'text', qo.text
              )
              ORDER BY opt_ord.pos
            )
            FROM jsonb_array_elements_text(
              COALESCE(v_attempt.option_orders -> q.id::TEXT, '[]'::JSONB)
            ) WITH ORDINALITY AS opt_ord(opt_id_text, pos)
            JOIN public.question_options qo ON qo.id = opt_ord.opt_id_text::UUID
          ),
          '[]'::JSONB
        )
      )
      ORDER BY q_ord.pos
    ),
    '[]'::JSONB
  )
  INTO v_questions_payload
  FROM jsonb_array_elements_text(v_attempt.question_order) WITH ORDINALITY AS q_ord(q_id_text, pos)
  JOIN public.questions q ON q.id = q_ord.q_id_text::UUID;

  SELECT COALESCE(
    jsonb_object_agg(aa.question_id::TEXT, aa.selected_option_id),
    '{}'::JSONB
  )
  INTO v_saved_answers
  FROM public.attempt_answers aa
  WHERE aa.attempt_id = v_attempt.id
    AND aa.selected_option_id IS NOT NULL;

  IF v_activity.mode = 'PRACTICE' AND v_activity.feedback_policy = 'IMMEDIATE' THEN
    v_immediate_feedback := public.private_get_attempt_immediate_feedback(v_attempt.id);
  END IF;

  RETURN jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'activityId', v_attempt.activity_id,
      'attemptNumber', v_attempt.attempt_number,
      'status', v_attempt.status,
      'startedAt', v_attempt.started_at
    ),
    'activity', jsonb_build_object(
      'id', v_activity.id,
      'axisId', v_activity.axis_id,
      'title', v_activity.title,
      'description', v_activity.description,
      'mode', v_activity.mode,
      'feedbackPolicy', v_activity.feedback_policy,
      'endsAt', v_activity.ends_at
    ),
    'questions', v_questions_payload,
    'answers', v_saved_answers,
    'immediateFeedback', v_immediate_feedback
  );
END;
$fn$;

-- 6. Salvar resposta parcial (retorna feedback somente se PRACTICE + IMMEDIATE)
CREATE OR REPLACE FUNCTION public.student_save_answer(
  p_token TEXT,
  p_attempt_id UUID,
  p_question_id UUID,
  p_option_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_attempt public.attempts%ROWTYPE;
  v_activity public.activities%ROWTYPE;
  v_option_valid BOOLEAN;
  v_selected_correct BOOLEAN;
  v_correct_option_id UUID;
  v_explanation TEXT;
  v_feedback JSONB := NULL;
BEGIN
  v_user := public.private_require_student(p_token);

  SELECT *
  INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id
    AND user_id = v_user.id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Tentativa não encontrada.';
  END IF;

  IF v_attempt.status <> 'IN_PROGRESS' THEN
    RAISE EXCEPTION 'ATTEMPT_CLOSED: Esta tentativa já foi finalizada.';
  END IF;

  SELECT *
  INTO v_activity
  FROM public.activities
  WHERE id = v_attempt.activity_id;

  IF v_activity.ends_at IS NOT NULL AND now() > v_activity.ends_at THEN
    RAISE EXCEPTION 'ACTIVITY_CLOSED: O prazo desta atividade já foi encerrado.';
  END IF;

  IF NOT (v_attempt.question_order @> jsonb_build_array(p_question_id::TEXT)) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Questão não pertence a esta tentativa.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.question_options qo
    WHERE qo.id = p_option_id
      AND qo.question_id = p_question_id
  )
  INTO v_option_valid;

  IF NOT v_option_valid THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Alternativa inválida para esta questão.';
  END IF;

  INSERT INTO public.attempt_answers (attempt_id, question_id, selected_option_id, is_correct)
  VALUES (v_attempt.id, p_question_id, p_option_id, NULL)
  ON CONFLICT (attempt_id, question_id) DO UPDATE
  SET selected_option_id = EXCLUDED.selected_option_id,
      is_correct = NULL;

  IF v_activity.mode = 'PRACTICE' AND v_activity.feedback_policy = 'IMMEDIATE' THEN
    SELECT qo.is_correct
    INTO v_selected_correct
    FROM public.question_options qo
    WHERE qo.id = p_option_id;

    SELECT qo.id
    INTO v_correct_option_id
    FROM public.question_options qo
    WHERE qo.question_id = p_question_id
      AND qo.is_correct = TRUE
    LIMIT 1;

    SELECT q.explanation_markdown
    INTO v_explanation
    FROM public.questions q
    WHERE q.id = p_question_id;

    v_feedback := jsonb_build_object(
      'isCorrect', COALESCE(v_selected_correct, FALSE),
      'correctOptionId', v_correct_option_id,
      'explanationMarkdown', v_explanation
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'questionId', p_question_id,
    'selectedOptionId', p_option_id,
    'feedback', v_feedback
  );
END;
$fn$;

-- 7. Submeter tentativa: correcao 100% no PostgreSQL, escala 0 a 10
CREATE OR REPLACE FUNCTION public.student_submit_attempt(
  p_token TEXT,
  p_attempt_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_attempt public.attempts%ROWTYPE;
  v_activity public.activities%ROWTYPE;
  v_total_count INT;
  v_correct_count INT;
  v_score NUMERIC(4,2);
  v_passing_grade NUMERIC(4,2) := 7.00;
  v_show_feedback BOOLEAN;
  v_review JSONB := NULL;
BEGIN
  v_user := public.private_require_student(p_token);

  SELECT *
  INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id
    AND user_id = v_user.id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Tentativa não encontrada.';
  END IF;

  SELECT *
  INTO v_activity
  FROM public.activities
  WHERE id = v_attempt.activity_id;

  SELECT COALESCE(ka.passing_grade, 7.00)
  INTO v_passing_grade
  FROM public.knowledge_axes ka
  WHERE ka.id = v_activity.axis_id;

  IF v_attempt.status = 'IN_PROGRESS' THEN
    INSERT INTO public.attempt_answers (attempt_id, question_id, selected_option_id, is_correct)
    SELECT v_attempt.id, q_id_text::UUID, NULL, FALSE
    FROM jsonb_array_elements_text(v_attempt.question_order) AS q_id_text
    ON CONFLICT (attempt_id, question_id) DO NOTHING;

    UPDATE public.attempt_answers aa
    SET is_correct = COALESCE(
      (
        SELECT qo.is_correct
        FROM public.question_options qo
        WHERE qo.id = aa.selected_option_id
          AND qo.question_id = aa.question_id
      ),
      FALSE
    )
    WHERE aa.attempt_id = v_attempt.id;

    SELECT
      jsonb_array_length(v_attempt.question_order),
      COUNT(*) FILTER (WHERE aa.is_correct = TRUE)
    INTO v_total_count, v_correct_count
    FROM public.attempt_answers aa
    WHERE aa.attempt_id = v_attempt.id;

    IF COALESCE(v_total_count, 0) > 0 THEN
      v_score := ROUND((v_correct_count::NUMERIC / v_total_count::NUMERIC) * 10.0, 2);
    ELSE
      v_score := 0.00;
    END IF;

    UPDATE public.attempts
    SET status = 'SUBMITTED',
        score = v_score,
        submitted_at = now()
    WHERE id = v_attempt.id
    RETURNING * INTO v_attempt;
  ELSE
    SELECT
      jsonb_array_length(v_attempt.question_order),
      COUNT(*) FILTER (WHERE aa.is_correct = TRUE)
    INTO v_total_count, v_correct_count
    FROM public.attempt_answers aa
    WHERE aa.attempt_id = v_attempt.id;
    v_score := COALESCE(v_attempt.score, 0.00);
  END IF;

  v_show_feedback := public.private_can_show_feedback(
    v_activity.feedback_policy,
    v_activity.ends_at,
    v_attempt.status
  );

  IF v_show_feedback THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'questionId', q.id,
          'promptMarkdown', q.prompt_markdown,
          'imageUrl', q.image_url,
          'explanationMarkdown', q.explanation_markdown,
          'selectedOptionId', aa.selected_option_id,
          'isCorrect', COALESCE(aa.is_correct, FALSE),
          'correctOptionId', (
            SELECT qo.id
            FROM public.question_options qo
            WHERE qo.question_id = q.id
              AND qo.is_correct = TRUE
            LIMIT 1
          ),
          'options', COALESCE(
            (
              SELECT jsonb_agg(
                jsonb_build_object(
                  'id', qo.id,
                  'text', qo.text,
                  'isCorrect', qo.is_correct
                )
                ORDER BY opt_ord.pos
              )
              FROM jsonb_array_elements_text(
                COALESCE(v_attempt.option_orders -> q.id::TEXT, '[]'::JSONB)
              ) WITH ORDINALITY AS opt_ord(opt_id_text, pos)
              JOIN public.question_options qo ON qo.id = opt_ord.opt_id_text::UUID
            ),
            '[]'::JSONB
          )
        )
        ORDER BY q_ord.pos
      ),
      '[]'::JSONB
    )
    INTO v_review
    FROM jsonb_array_elements_text(v_attempt.question_order) WITH ORDINALITY AS q_ord(q_id_text, pos)
    JOIN public.questions q ON q.id = q_ord.q_id_text::UUID
    LEFT JOIN public.attempt_answers aa
      ON aa.attempt_id = v_attempt.id
     AND aa.question_id = q.id;
  END IF;

  RETURN jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'activityId', v_attempt.activity_id,
      'attemptNumber', v_attempt.attempt_number,
      'status', v_attempt.status,
      'score', v_score,
      'submittedAt', v_attempt.submitted_at
    ),
    'axisId', v_activity.axis_id,
    'activityTitle', v_activity.title,
    'passingGrade', COALESCE(v_passing_grade, 7.00),
    'correctCount', COALESCE(v_correct_count, 0),
    'totalCount', COALESCE(v_total_count, 0),
    'feedbackVisible', v_show_feedback,
    'feedbackPolicy', v_activity.feedback_policy,
    'endsAt', v_activity.ends_at,
    'review', v_review
  );
END;
$fn$;

-- 8. Consultar resultado de uma tentativa ja submetida
CREATE OR REPLACE FUNCTION public.student_get_attempt_result(
  p_token TEXT,
  p_attempt_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_attempt public.attempts%ROWTYPE;
BEGIN
  v_user := public.private_require_student(p_token);

  SELECT *
  INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id
    AND user_id = v_user.id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Tentativa não encontrada.';
  END IF;

  IF v_attempt.status <> 'SUBMITTED' THEN
    RAISE EXCEPTION 'ATTEMPT_IN_PROGRESS: Finalize a tentativa antes de consultar o resultado.';
  END IF;

  RETURN public.student_submit_attempt(p_token, p_attempt_id);
END;
$fn$;

-- 9. Dados para diagnostico hierarquico do estudante por Eixo
CREATE OR REPLACE FUNCTION public.student_get_diagnostics(
  p_token TEXT,
  p_axis_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_axes JSONB;
  v_topics JSONB;
  v_answers JSONB;
BEGIN
  v_user := public.private_require_student(p_token);

  IF p_axis_id IS NOT NULL AND NOT public.student_can_access_axis(v_user.id, p_axis_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Eixo de Conhecimento não acessível para este usuário.';
  END IF;

  WITH target_axes AS (
    SELECT ka.*
    FROM public.knowledge_axes ka
    WHERE public.student_can_access_axis(v_user.id, ka.id) = TRUE
      AND (p_axis_id IS NULL OR ka.id = p_axis_id)
  )
  SELECT
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', ta.id,
            'code', ta.code,
            'name', ta.name,
            'passingGrade', ta.passing_grade
          )
          ORDER BY COALESCE(ta.code, ''), ta.name
        )
        FROM target_axes ta
      ),
      '[]'::JSONB
    ),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', t.id,
            'axisId', t.axis_id,
            'parentTopicId', t.parent_topic_id,
            'code', t.code,
            'name', t.name,
            'orderIndex', t.order_index
          )
          ORDER BY t.order_index, COALESCE(t.code, ''), t.name
        )
        FROM public.topics t
        JOIN target_axes ta ON ta.id = t.axis_id
      ),
      '[]'::JSONB
    ),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'questionId', q.id,
            'axisId', q.axis_id,
            'isCorrect', COALESCE(aa.is_correct, FALSE),
            'topicIds', COALESCE(
              (
                SELECT jsonb_agg(qt.topic_id)
                FROM public.question_topics qt
                WHERE qt.question_id = q.id
              ),
              '[]'::JSONB
            )
          )
        )
        FROM public.attempt_answers aa
        JOIN public.attempts atp ON atp.id = aa.attempt_id
        JOIN public.questions q ON q.id = aa.question_id
        JOIN target_axes ta ON ta.id = q.axis_id
        WHERE atp.user_id = v_user.id
          AND atp.status = 'SUBMITTED'
      ),
      '[]'::JSONB
    )
  INTO v_axes, v_topics, v_answers;

  RETURN jsonb_build_object(
    'axes', v_axes,
    'topics', v_topics,
    'answers', v_answers
  );
END;
$fn$;

-- 10. Opt-in de participacao no ranking de um Eixo
CREATE OR REPLACE FUNCTION public.student_toggle_ranking_opt_in(
  p_token TEXT,
  p_axis_id UUID,
  p_opt_in BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_opt_in BOOLEAN := COALESCE(p_opt_in, FALSE);
BEGIN
  v_user := public.private_require_student(p_token);

  IF NOT public.student_can_access_axis(v_user.id, p_axis_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Inscreva-se neste Eixo de Conhecimento para configurar o ranking.';
  END IF;

  UPDATE public.axis_enrollments
  SET show_in_ranking = v_opt_in
  WHERE user_id = v_user.id
    AND axis_id = p_axis_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'axisId', p_axis_id,
    'showInRanking', v_opt_in
  );
END;
$fn$;

-- 11. Ranking semanal e geral do Eixo (opt-in, exibe apenas displayName)
CREATE OR REPLACE FUNCTION public.student_get_axis_ranking(
  p_token TEXT,
  p_axis_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_show_in_ranking BOOLEAN := FALSE;
  v_week_start TIMESTAMPTZ;
  v_weekly JSONB;
  v_all_time JSONB;
BEGIN
  v_user := public.private_require_student(p_token);

  IF NOT public.student_can_access_axis(v_user.id, p_axis_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Inscreva-se neste Eixo de Conhecimento para ver o ranking.';
  END IF;

  SELECT COALESCE(ae.show_in_ranking, FALSE)
  INTO v_show_in_ranking
  FROM public.axis_enrollments ae
  WHERE ae.user_id = v_user.id
    AND ae.axis_id = p_axis_id
  LIMIT 1;

  v_week_start :=
    (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '6 days')
    AT TIME ZONE 'America/Sao_Paulo';

  WITH participants AS (
    SELECT
      u.id AS student_id,
      u.display_name,
      public.private_compute_axis_xp(u.id, p_axis_id, v_week_start) AS weekly_xp,
      public.private_compute_axis_xp(u.id, p_axis_id, NULL) AS total_axis_xp,
      public.private_compute_student_gamification(u.id) AS gam
    FROM public.axis_enrollments ae
    JOIN public.users u ON u.id = ae.user_id
    WHERE ae.axis_id = p_axis_id
      AND ae.show_in_ranking = TRUE
      AND u.role = 'STUDENT'
      AND u.active = TRUE
  ),
  weekly_ranked AS (
    SELECT
      ROW_NUMBER() OVER (ORDER BY weekly_xp DESC, display_name ASC) AS rank_pos,
      student_id,
      display_name,
      weekly_xp,
      gam
    FROM participants
    ORDER BY rank_pos
    LIMIT 20
  ),
  all_time_ranked AS (
    SELECT
      ROW_NUMBER() OVER (ORDER BY total_axis_xp DESC, display_name ASC) AS rank_pos,
      student_id,
      display_name,
      total_axis_xp,
      gam
    FROM participants
    ORDER BY rank_pos
    LIMIT 20
  )
  SELECT
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'rank', wr.rank_pos,
            'studentId', wr.student_id,
            'displayName', wr.display_name,
            'isCurrentUser', wr.student_id = v_user.id,
            'xp', wr.weekly_xp,
            'level', COALESCE((wr.gam ->> 'level')::INT, 1),
            'currentStreak', COALESCE((wr.gam ->> 'currentStreak')::INT, 0)
          )
          ORDER BY wr.rank_pos
        )
        FROM weekly_ranked wr
      ),
      '[]'::JSONB
    ),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'rank', ar.rank_pos,
            'studentId', ar.student_id,
            'displayName', ar.display_name,
            'isCurrentUser', ar.student_id = v_user.id,
            'xp', ar.total_axis_xp,
            'level', COALESCE((ar.gam ->> 'level')::INT, 1),
            'currentStreak', COALESCE((ar.gam ->> 'currentStreak')::INT, 0)
          )
          ORDER BY ar.rank_pos
        )
        FROM all_time_ranked ar
      ),
      '[]'::JSONB
    )
  INTO v_weekly, v_all_time;

  RETURN jsonb_build_object(
    'showInRanking', v_show_in_ranking,
    'weekly', v_weekly,
    'allTime', v_all_time
  );
END;
$fn$;

-- 12. Iniciar sessao de Revisao Guiada (ANTI-COLA: nunca retorna gabarito)
CREATE OR REPLACE FUNCTION public.student_start_review_session(
  p_token TEXT,
  p_axis_id UUID,
  p_limit INT DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 5), 1), 20);
  v_question_ids UUID[];
  v_question_order JSONB;
  v_option_orders JSONB := '{}'::JSONB;
  v_qid UUID;
  v_opt_ids UUID[];
  v_session public.review_sessions%ROWTYPE;
  v_questions_payload JSONB;
BEGIN
  v_user := public.private_require_student(p_token);

  IF NOT public.student_can_access_axis(v_user.id, p_axis_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Inscreva-se neste Eixo de Conhecimento para iniciar uma revisão.';
  END IF;

  WITH weak_topics AS (
    SELECT qt.topic_id
    FROM public.question_topics qt
    JOIN public.questions q ON q.id = qt.question_id AND q.axis_id = p_axis_id
    JOIN public.attempt_answers aa ON aa.question_id = q.id
    JOIN public.attempts atp ON atp.id = aa.attempt_id
      AND atp.user_id = v_user.id
      AND atp.status = 'SUBMITTED'
    GROUP BY qt.topic_id
    HAVING (COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)::NUMERIC / GREATEST(COUNT(aa.id), 1)::NUMERIC) < 0.70
  ),
  question_recent_error AS (
    SELECT
      q.id AS question_id,
      EXISTS (
        SELECT 1
        FROM public.attempt_answers aa
        JOIN public.attempts atp ON atp.id = aa.attempt_id
        WHERE atp.user_id = v_user.id
          AND atp.status = 'SUBMITTED'
          AND aa.question_id = q.id
          AND aa.is_correct = FALSE
      ) AS had_official_error,
      EXISTS (
        SELECT 1
        FROM public.review_answers ra
        JOIN public.review_sessions rs ON rs.id = ra.session_id
        WHERE rs.user_id = v_user.id
          AND ra.question_id = q.id
          AND ra.is_correct = FALSE
      ) AS had_review_error,
      EXISTS (
        SELECT 1
        FROM public.question_topics qt
        JOIN weak_topics wt ON wt.topic_id = qt.topic_id
        WHERE qt.question_id = q.id
      ) AS in_weak_topic
    FROM public.questions q
    WHERE q.axis_id = p_axis_id
      AND EXISTS (SELECT 1 FROM public.question_options qo WHERE qo.question_id = q.id)
      AND NOT EXISTS (
        SELECT 1
        FROM public.activity_questions aq
        JOIN public.activities act ON act.id = aq.activity_id
        WHERE aq.question_id = q.id
          AND act.published = TRUE
          AND act.mode = 'GRADED'
          AND act.feedback_policy = 'AFTER_DEADLINE'
          AND (act.ends_at IS NULL OR now() < act.ends_at)
      )
  ),
  ranked AS (
    SELECT
      question_id,
      CASE
        WHEN had_official_error OR had_review_error THEN 1
        WHEN in_weak_topic THEN 2
        ELSE 3
      END AS priority_tier
    FROM question_recent_error
    ORDER BY priority_tier ASC, random()
    LIMIT v_limit
  )
  SELECT array_agg(question_id ORDER BY priority_tier ASC, random())
  INTO v_question_ids
  FROM ranked;

  IF v_question_ids IS NULL OR array_length(v_question_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'NO_QUESTIONS: Não há questões disponíveis para revisão neste eixo no momento.';
  END IF;

  v_question_order := public.private_shuffle_uuid_array(v_question_ids, FALSE);

  FOREACH v_qid IN ARRAY v_question_ids LOOP
    SELECT array_agg(qo.id ORDER BY qo.order_index, qo.id)
    INTO v_opt_ids
    FROM public.question_options qo
    WHERE qo.question_id = v_qid;

    v_option_orders := v_option_orders || jsonb_build_object(
      v_qid::TEXT,
      public.private_shuffle_uuid_array(v_opt_ids, TRUE)
    );
  END LOOP;

  INSERT INTO public.review_sessions (
    user_id,
    axis_id,
    status,
    question_order,
    option_orders,
    question_count,
    correct_count
  )
  VALUES (
    v_user.id,
    p_axis_id,
    'IN_PROGRESS',
    v_question_order,
    v_option_orders,
    array_length(v_question_ids, 1),
    0
  )
  RETURNING * INTO v_session;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'type', q.type,
        'promptMarkdown', q.prompt_markdown,
        'imageUrl', q.image_url,
        'topicNames', COALESCE(
          (
            SELECT jsonb_agg(t.name ORDER BY t.order_index, t.name)
            FROM public.question_topics qt
            JOIN public.topics t ON t.id = qt.topic_id
            WHERE qt.question_id = q.id
          ),
          '[]'::JSONB
        ),
        'options', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', qo.id,
                'text', qo.text
              )
              ORDER BY opt_ord.pos
            )
            FROM jsonb_array_elements_text(
              COALESCE(v_session.option_orders -> q.id::TEXT, '[]'::JSONB)
            ) WITH ORDINALITY AS opt_ord(opt_id_text, pos)
            JOIN public.question_options qo ON qo.id = opt_ord.opt_id_text::UUID
          ),
          '[]'::JSONB
        )
      )
      ORDER BY q_ord.pos
    ),
    '[]'::JSONB
  )
  INTO v_questions_payload
  FROM jsonb_array_elements_text(v_session.question_order) WITH ORDINALITY AS q_ord(q_id_text, pos)
  JOIN public.questions q ON q.id = q_ord.q_id_text::UUID;

  RETURN jsonb_build_object(
    'session', jsonb_build_object(
      'id', v_session.id,
      'axisId', v_session.axis_id,
      'status', v_session.status,
      'questionCount', v_session.question_count,
      'startedAt', v_session.started_at
    ),
    'questions', v_questions_payload
  );
END;
$fn$;

-- 13. Responder questao da Revisao Guiada com feedback imediato
CREATE OR REPLACE FUNCTION public.student_answer_review_question(
  p_token TEXT,
  p_session_id UUID,
  p_question_id UUID,
  p_selected_option_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_session public.review_sessions%ROWTYPE;
  v_existing public.review_answers%ROWTYPE;
  v_selected_correct BOOLEAN := FALSE;
  v_correct_option_id UUID;
  v_explanation TEXT;
  v_answered_count INT := 0;
  v_correct_count INT := 0;
  v_session_completed BOOLEAN := FALSE;
  v_xp_earned INT := 0;
BEGIN
  v_user := public.private_require_student(p_token);

  SELECT *
  INTO v_session
  FROM public.review_sessions
  WHERE id = p_session_id
    AND user_id = v_user.id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Sessão de revisão não encontrada.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(v_session.question_order) AS q_id_text
    WHERE q_id_text::UUID = p_question_id
  ) THEN
    RAISE EXCEPTION 'VALIDATION: Questão não pertence a esta sessão de revisão.';
  END IF;

  SELECT ra.*
  INTO v_existing
  FROM public.review_answers ra
  WHERE ra.session_id = v_session.id
    AND ra.question_id = p_question_id
  LIMIT 1;

  IF NOT FOUND THEN
    IF v_session.status <> 'IN_PROGRESS' THEN
      RAISE EXCEPTION 'SESSION_COMPLETED: Esta sessão de revisão já foi concluída.';
    END IF;

    SELECT qo.is_correct
    INTO v_selected_correct
    FROM public.question_options qo
    WHERE qo.id = p_selected_option_id
      AND qo.question_id = p_question_id
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'VALIDATION: Alternativa inválida para esta questão.';
    END IF;

    INSERT INTO public.review_answers (
      session_id,
      question_id,
      selected_option_id,
      is_correct
    )
    VALUES (
      v_session.id,
      p_question_id,
      p_selected_option_id,
      COALESCE(v_selected_correct, FALSE)
    )
    RETURNING * INTO v_existing;
  END IF;

  SELECT qo.id
  INTO v_correct_option_id
  FROM public.question_options qo
  WHERE qo.question_id = p_question_id
    AND qo.is_correct = TRUE
  LIMIT 1;

  SELECT q.explanation_markdown
  INTO v_explanation
  FROM public.questions q
  WHERE q.id = p_question_id;

  SELECT
    COUNT(*)::INT,
    COUNT(*) FILTER (WHERE ra.is_correct = TRUE)::INT
  INTO v_answered_count, v_correct_count
  FROM public.review_answers ra
  WHERE ra.session_id = v_session.id;

  IF v_answered_count >= v_session.question_count AND v_session.status = 'IN_PROGRESS' THEN
    UPDATE public.review_sessions
    SET status = 'COMPLETED',
        correct_count = v_correct_count,
        completed_at = now()
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  ELSE
    UPDATE public.review_sessions
    SET correct_count = v_correct_count
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  v_session_completed := v_session.status = 'COMPLETED';
  IF v_session_completed THEN
    v_xp_earned := 15 + (v_answered_count * 3) + (v_correct_count * 10);
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'questionId', p_question_id,
    'selectedOptionId', v_existing.selected_option_id,
    'isCorrect', v_existing.is_correct,
    'correctOptionId', v_correct_option_id,
    'explanationMarkdown', v_explanation,
    'answeredCount', v_answered_count,
    'questionCount', v_session.question_count,
    'sessionCompleted', v_session_completed,
    'correctCount', v_correct_count,
    'xpEarned', v_xp_earned
  );
END;
$fn$;

-- 14. Concluir manualmente uma sessao de Revisao Guiada
CREATE OR REPLACE FUNCTION public.student_complete_review_session(
  p_token TEXT,
  p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_session public.review_sessions%ROWTYPE;
  v_answered_count INT := 0;
  v_correct_count INT := 0;
  v_xp_earned INT := 0;
BEGIN
  v_user := public.private_require_student(p_token);

  SELECT *
  INTO v_session
  FROM public.review_sessions
  WHERE id = p_session_id
    AND user_id = v_user.id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Sessão de revisão não encontrada.';
  END IF;

  SELECT
    COUNT(*)::INT,
    COUNT(*) FILTER (WHERE ra.is_correct = TRUE)::INT
  INTO v_answered_count, v_correct_count
  FROM public.review_answers ra
  WHERE ra.session_id = v_session.id;

  IF v_session.status = 'IN_PROGRESS' THEN
    UPDATE public.review_sessions
    SET status = 'COMPLETED',
        correct_count = v_correct_count,
        completed_at = COALESCE(completed_at, now())
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  IF v_answered_count > 0 AND EXISTS (
    SELECT 1
    FROM public.review_answers ra
    WHERE ra.session_id = v_session.id
  ) THEN
    v_xp_earned := 15 + (v_answered_count * 3) + (v_correct_count * 10);
  ELSE
    v_xp_earned := 0;
  END IF;

  RETURN jsonb_build_object(
    'sessionId', v_session.id,
    'status', v_session.status,
    'answeredCount', v_answered_count,
    'questionCount', v_session.question_count,
    'correctCount', v_correct_count,
    'xpEarned', v_xp_earned
  );
END;
$fn$;

-- =============================================================================
-- RPCs DO ADMINISTRADOR
-- =============================================================================

-- 1. Dashboard administrativo
CREATE OR REPLACE FUNCTION public.admin_get_dashboard(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_counts JSONB;
  v_critical_topics JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT jsonb_build_object(
    'axes', (SELECT COUNT(*) FROM public.knowledge_axes),
    'topics', (SELECT COUNT(*) FROM public.topics),
    'students', (SELECT COUNT(*) FROM public.users WHERE role = 'STUDENT' AND active = TRUE),
    'questions', (SELECT COUNT(*) FROM public.questions),
    'publishedActivities', (SELECT COUNT(*) FROM public.activities WHERE published = TRUE),
    'submittedAttempts', (SELECT COUNT(*) FROM public.attempts WHERE status = 'SUBMITTED')
  )
  INTO v_counts;

  SELECT COALESCE(
    jsonb_agg(row_data),
    '[]'::JSONB
  )
  INTO v_critical_topics
  FROM (
    SELECT jsonb_build_object(
      'topicId', t.id,
      'topicCode', t.code,
      'topicName', t.name,
      'axisId', ka.id,
      'axisName', ka.name,
      'totalAnswers', COUNT(aa.id),
      'correctAnswers', COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE),
      'accuracyPct', ROUND(
        (COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)::NUMERIC / COUNT(aa.id)::NUMERIC) * 100,
        1
      )
    ) AS row_data
    FROM public.attempt_answers aa
    JOIN public.attempts atp ON atp.id = aa.attempt_id AND atp.status = 'SUBMITTED'
    JOIN public.question_topics qt ON qt.question_id = aa.question_id
    JOIN public.topics t ON t.id = qt.topic_id
    JOIN public.knowledge_axes ka ON ka.id = t.axis_id
    GROUP BY t.id, t.code, t.name, ka.id, ka.name
    HAVING COUNT(aa.id) >= 1
       AND (COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)::NUMERIC / COUNT(aa.id)::NUMERIC) < 0.70
    ORDER BY (COUNT(aa.id) FILTER (WHERE aa.is_correct = TRUE)::NUMERIC / COUNT(aa.id)::NUMERIC) ASC,
             COUNT(aa.id) DESC
    LIMIT 5
  ) sub;

  RETURN jsonb_build_object(
    'counts', v_counts,
    'criticalTopics', v_critical_topics
  );
END;
$fn$;

-- 2. Eixos de Conhecimento e Arvore de Topicos
CREATE OR REPLACE FUNCTION public.admin_list_axes(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_axes JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ka.id,
        'code', ka.code,
        'name', ka.name,
        'description', ka.description,
        'passingGrade', ka.passing_grade,
        'published', ka.published,
        'createdAt', ka.created_at,
        'topicCount', (SELECT COUNT(*) FROM public.topics t WHERE t.axis_id = ka.id),
        'questionCount', (SELECT COUNT(*) FROM public.questions q WHERE q.axis_id = ka.id),
        'activityCount', (SELECT COUNT(*) FROM public.activities act WHERE act.axis_id = ka.id),
        'enrolledCount', (SELECT COUNT(*) FROM public.axis_enrollments ae WHERE ae.axis_id = ka.id)
      )
      ORDER BY COALESCE(ka.code, ''), ka.name
    ),
    '[]'::JSONB
  )
  INTO v_axes
  FROM public.knowledge_axes ka;

  RETURN v_axes;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_upsert_axis(
  p_token TEXT,
  p_id UUID DEFAULT NULL,
  p_code TEXT DEFAULT NULL,
  p_name TEXT DEFAULT '',
  p_description TEXT DEFAULT NULL,
  p_passing_grade NUMERIC DEFAULT 7.0,
  p_published BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_name TEXT := trim(COALESCE(p_name, ''));
  v_code TEXT := NULLIF(trim(COALESCE(p_code, '')), '');
  v_passing_grade NUMERIC := COALESCE(p_passing_grade, 7.0);
  v_axis public.knowledge_axes%ROWTYPE;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Nome do Eixo de Conhecimento é obrigatório.';
  END IF;

  IF v_passing_grade < 0 OR v_passing_grade > 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: A nota de corte deve estar entre 0 e 10.';
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.knowledge_axes
    SET code = v_code,
        name = v_name,
        description = NULLIF(trim(COALESCE(p_description, '')), ''),
        passing_grade = v_passing_grade,
        published = COALESCE(p_published, TRUE)
    WHERE id = p_id
    RETURNING * INTO v_axis;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado.';
    END IF;
  ELSE
    INSERT INTO public.knowledge_axes (code, name, description, passing_grade, published)
    VALUES (
      v_code,
      v_name,
      NULLIF(trim(COALESCE(p_description, '')), ''),
      v_passing_grade,
      COALESCE(p_published, TRUE)
    )
    RETURNING * INTO v_axis;
  END IF;

  RETURN jsonb_build_object(
    'id', v_axis.id,
    'code', v_axis.code,
    'name', v_axis.name,
    'description', v_axis.description,
    'passingGrade', v_axis.passing_grade,
    'published', v_axis.published,
    'createdAt', v_axis.created_at
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_delete_axis(p_token TEXT, p_axis_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  PERFORM public.private_require_admin(p_token);
  DELETE FROM public.knowledge_axes WHERE id = p_axis_id;
  RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_get_axis_detail(p_token TEXT, p_axis_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_axis public.knowledge_axes%ROWTYPE;
  v_topics JSONB;
  v_students JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT * INTO v_axis FROM public.knowledge_axes WHERE id = p_axis_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'axisId', t.axis_id,
        'parentTopicId', t.parent_topic_id,
        'code', t.code,
        'name', t.name,
        'orderIndex', t.order_index
      )
      ORDER BY t.order_index, COALESCE(t.code, ''), t.name
    ),
    '[]'::JSONB
  )
  INTO v_topics
  FROM public.topics t
  WHERE t.axis_id = p_axis_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', u.id,
        'username', u.username,
        'displayName', u.display_name,
        'active', u.active,
        'enrolledAt', ae.enrolled_at
      )
      ORDER BY u.display_name
    ),
    '[]'::JSONB
  )
  INTO v_students
  FROM public.axis_enrollments ae
  JOIN public.users u ON u.id = ae.user_id
  WHERE ae.axis_id = p_axis_id
    AND u.role = 'STUDENT';

  RETURN jsonb_build_object(
    'axis', jsonb_build_object(
      'id', v_axis.id,
      'code', v_axis.code,
      'name', v_axis.name,
      'description', v_axis.description,
      'passingGrade', v_axis.passing_grade,
      'published', v_axis.published,
      'createdAt', v_axis.created_at
    ),
    'topics', v_topics,
    'students', v_students
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_upsert_topic(
  p_token TEXT,
  p_axis_id UUID,
  p_id UUID DEFAULT NULL,
  p_parent_topic_id UUID DEFAULT NULL,
  p_code TEXT DEFAULT NULL,
  p_name TEXT DEFAULT '',
  p_order_index INT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_name TEXT := trim(COALESCE(p_name, ''));
  v_code TEXT := NULLIF(trim(COALESCE(p_code, '')), '');
  v_topic public.topics%ROWTYPE;
  v_has_cycle BOOLEAN := FALSE;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF p_axis_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.knowledge_axes ka WHERE ka.id = p_axis_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado.';
  END IF;

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Nome do tópico é obrigatório.';
  END IF;

  IF p_parent_topic_id IS NOT NULL THEN
    IF p_id IS NOT NULL AND p_parent_topic_id = p_id THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Um tópico não pode ser pai de si mesmo.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.topics t
      WHERE t.id = p_parent_topic_id
        AND t.axis_id = p_axis_id
    ) THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: O tópico pai deve pertencer ao mesmo Eixo de Conhecimento.';
    END IF;

    IF p_id IS NOT NULL THEN
      WITH RECURSIVE ancestors AS (
        SELECT id, parent_topic_id
        FROM public.topics
        WHERE id = p_parent_topic_id
          AND axis_id = p_axis_id
        UNION ALL
        SELECT t.id, t.parent_topic_id
        FROM public.topics t
        JOIN ancestors a ON t.id = a.parent_topic_id
        WHERE t.axis_id = p_axis_id
      )
      SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = p_id)
      INTO v_has_cycle;

      IF v_has_cycle THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: A hierarquia selecionada criaria um ciclo entre tópicos.';
      END IF;
    END IF;
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.topics
    SET parent_topic_id = p_parent_topic_id,
        code = v_code,
        name = v_name,
        order_index = COALESCE(p_order_index, 0)
    WHERE id = p_id AND axis_id = p_axis_id
    RETURNING * INTO v_topic;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Tópico não encontrado.';
    END IF;
  ELSE
    INSERT INTO public.topics (axis_id, parent_topic_id, code, name, order_index)
    VALUES (p_axis_id, p_parent_topic_id, v_code, v_name, COALESCE(p_order_index, 0))
    RETURNING * INTO v_topic;
  END IF;

  RETURN jsonb_build_object(
    'id', v_topic.id,
    'axisId', v_topic.axis_id,
    'parentTopicId', v_topic.parent_topic_id,
    'code', v_topic.code,
    'name', v_topic.name,
    'orderIndex', v_topic.order_index
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_delete_topic(p_token TEXT, p_topic_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  PERFORM public.private_require_admin(p_token);
  DELETE FROM public.topics WHERE id = p_topic_id;
  RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

-- 3. Gestao de Estudantes (criados pelo administrador)
CREATE OR REPLACE FUNCTION public.admin_create_student(
  p_token TEXT,
  p_username TEXT,
  p_display_name TEXT,
  p_pin TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_username TEXT := lower(trim(COALESCE(p_username, '')));
  v_display_name TEXT := trim(COALESCE(p_display_name, ''));
  v_pin TEXT := COALESCE(NULLIF(trim(COALESCE(p_pin, '')), ''), public.private_generate_pin(6));
  v_user public.users%ROWTYPE;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF v_username !~ '^[a-z0-9][a-z0-9._-]{2,31}$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Nome de usuário inválido. Use de 3 a 32 caracteres (letras minúsculas, números, ., _ ou -).';
  END IF;

  IF length(v_display_name) < 2 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Informe o nome ou apelido do estudante (mínimo 2 caracteres).';
  END IF;

  IF length(v_pin) < 4 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: O PIN deve ter pelo menos 4 caracteres.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE lower(u.username) = v_username) THEN
    RAISE EXCEPTION 'USERNAME_TAKEN: Este nome de usuário já está em uso. Escolha outro.';
  END IF;

  INSERT INTO public.users (username, display_name, password_hash, role, active)
  VALUES (
    v_username,
    v_display_name,
    extensions.crypt(v_pin, extensions.gen_salt('bf', 10)),
    'STUDENT',
    TRUE
  )
  RETURNING * INTO v_user;

  RETURN jsonb_build_object(
    'id', v_user.id,
    'username', v_user.username,
    'displayName', v_user.display_name,
    'tempPin', v_pin
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_create_students_batch(
  p_token TEXT,
  p_students JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_item JSONB;
  v_idx INT := 0;
  v_display_name TEXT;
  v_base_username TEXT;
  v_final_username TEXT;
  v_pin TEXT;
  v_auto_username BOOLEAN;
  v_suffix INT;
  v_found_free BOOLEAN;
  v_user public.users%ROWTYPE;
  v_created JSONB := '[]'::JSONB;
  v_errors JSONB := '[]'::JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF p_students IS NULL OR jsonb_typeof(p_students) <> 'array' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Envie um array válido de estudantes.';
  END IF;

  IF jsonb_array_length(p_students) = 0 OR jsonb_array_length(p_students) > 200 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: O lote deve conter entre 1 e 200 estudantes por envio.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_students) LOOP
    v_idx := v_idx + 1;
    v_display_name := trim(COALESCE(v_item ->> 'displayName', ''));
    v_base_username := lower(trim(COALESCE(v_item ->> 'username', '')));
    v_pin := COALESCE(NULLIF(trim(COALESCE(v_item ->> 'pin', '')), ''), public.private_generate_pin(6));
    v_auto_username := COALESCE((v_item ->> 'autoUsername')::BOOLEAN, FALSE);

    IF length(v_display_name) < 2 THEN
      v_errors := v_errors || jsonb_build_object(
        'index', v_idx,
        'displayName', v_display_name,
        'username', v_base_username,
        'message', 'Nome deve ter pelo menos 2 caracteres.'
      );
      CONTINUE;
    END IF;

    IF length(v_pin) < 4 THEN
      v_errors := v_errors || jsonb_build_object(
        'index', v_idx,
        'displayName', v_display_name,
        'username', v_base_username,
        'message', 'PIN deve ter pelo menos 4 caracteres.'
      );
      CONTINUE;
    END IF;

    IF v_base_username !~ '^[a-z0-9][a-z0-9._-]{2,31}$' THEN
      v_errors := v_errors || jsonb_build_object(
        'index', v_idx,
        'displayName', v_display_name,
        'username', v_base_username,
        'message', 'Nome de usuário inválido (use 3 a 32 caracteres: a-z, 0-9, ., _ ou -).'
      );
      CONTINUE;
    END IF;

    v_final_username := v_base_username;
    IF EXISTS (SELECT 1 FROM public.users u WHERE lower(u.username) = v_final_username) THEN
      IF NOT v_auto_username THEN
        v_errors := v_errors || jsonb_build_object(
          'index', v_idx,
          'displayName', v_display_name,
          'username', v_base_username,
          'message', 'Nome de usuário já está em uso.'
        );
        CONTINUE;
      END IF;

      v_found_free := FALSE;
      FOR v_suffix IN 2..999 LOOP
        v_final_username := left(v_base_username, 32 - length(v_suffix::TEXT)) || v_suffix::TEXT;
        IF v_final_username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'
          AND NOT EXISTS (SELECT 1 FROM public.users u WHERE lower(u.username) = v_final_username)
        THEN
          v_found_free := TRUE;
          EXIT;
        END IF;
      END LOOP;

      IF NOT v_found_free THEN
        v_errors := v_errors || jsonb_build_object(
          'index', v_idx,
          'displayName', v_display_name,
          'username', v_base_username,
          'message', 'Não foi possível gerar usuário único automaticamente.'
        );
        CONTINUE;
      END IF;
    END IF;

    INSERT INTO public.users (username, display_name, password_hash, role, active)
    VALUES (
      v_final_username,
      v_display_name,
      extensions.crypt(v_pin, extensions.gen_salt('bf', 10)),
      'STUDENT',
      TRUE
    )
    RETURNING * INTO v_user;

    v_created := v_created || jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'displayName', v_user.display_name,
      'tempPin', v_pin
    );
  END LOOP;

  RETURN jsonb_build_object(
    'created', v_created,
    'errors', v_errors
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_list_students(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_students JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', u.id,
        'username', u.username,
        'displayName', u.display_name,
        'active', u.active,
        'createdAt', u.created_at,
        'engagement', public.private_compute_student_gamification(u.id),
        'axes', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', ka.id,
                'code', ka.code,
                'name', ka.name
              )
              ORDER BY COALESCE(ka.code, ''), ka.name
            )
            FROM public.axis_enrollments ae
            JOIN public.knowledge_axes ka ON ka.id = ae.axis_id
            WHERE ae.user_id = u.id
          ),
          '[]'::JSONB
        )
      )
      ORDER BY u.display_name, u.username
    ),
    '[]'::JSONB
  )
  INTO v_students
  FROM public.users u
  WHERE u.role = 'STUDENT';

  RETURN v_students;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_toggle_student_active(
  p_token TEXT,
  p_student_id UUID,
  p_active BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  PERFORM public.private_require_admin(p_token);

  UPDATE public.users
  SET active = COALESCE(p_active, TRUE)
  WHERE id = p_student_id
    AND role = 'STUDENT'
  RETURNING * INTO v_user;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Estudante não encontrado.';
  END IF;

  IF v_user.active = FALSE THEN
    DELETE FROM public.user_sessions WHERE user_id = v_user.id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_user.id,
    'username', v_user.username,
    'displayName', v_user.display_name,
    'active', v_user.active
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_update_student(
  p_token TEXT,
  p_student_id UUID,
  p_display_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_display_name TEXT := trim(COALESCE(p_display_name, ''));
  v_user public.users%ROWTYPE;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF length(v_display_name) < 2 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Informe o nome ou apelido do estudante (mínimo 2 caracteres).';
  END IF;

  UPDATE public.users
  SET display_name = v_display_name
  WHERE id = p_student_id
    AND role = 'STUDENT'
  RETURNING * INTO v_user;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Estudante não encontrado.';
  END IF;

  RETURN jsonb_build_object(
    'id', v_user.id,
    'username', v_user.username,
    'displayName', v_user.display_name,
    'active', v_user.active
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_delete_student(p_token TEXT, p_student_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  PERFORM public.private_require_admin(p_token);
  DELETE FROM public.users WHERE id = p_student_id AND role = 'STUDENT';
  RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

-- 4. Banco de Questoes
CREATE OR REPLACE FUNCTION public.admin_list_questions(
  p_token TEXT,
  p_axis_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_questions JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'axisId', q.axis_id,
        'type', q.type,
        'promptMarkdown', q.prompt_markdown,
        'imageUrl', q.image_url,
        'explanationMarkdown', q.explanation_markdown,
        'createdAt', q.created_at,
        'topicIds', COALESCE(
          (
            SELECT jsonb_agg(qt.topic_id)
            FROM public.question_topics qt
            WHERE qt.question_id = q.id
          ),
          '[]'::JSONB
        ),
        'options', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', qo.id,
                'text', qo.text,
                'isCorrect', qo.is_correct,
                'orderIndex', qo.order_index
              )
              ORDER BY qo.order_index, qo.id
            )
            FROM public.question_options qo
            WHERE qo.question_id = q.id
          ),
          '[]'::JSONB
        )
      )
      ORDER BY q.created_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_questions
  FROM public.questions q
  WHERE q.axis_id = p_axis_id;

  RETURN v_questions;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_upsert_question(
  p_token TEXT,
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_id UUID;
  v_axis_id UUID;
  v_type public.question_type;
  v_prompt TEXT := trim(COALESCE(p_payload ->> 'promptMarkdown', ''));
  v_image_url TEXT := NULLIF(trim(COALESCE(p_payload ->> 'imageUrl', '')), '');
  v_explanation TEXT := NULLIF(trim(COALESCE(p_payload ->> 'explanationMarkdown', '')), '');
  v_options JSONB := COALESCE(p_payload -> 'options', '[]'::JSONB);
  v_topic_ids JSONB := COALESCE(p_payload -> 'topicIds', '[]'::JSONB);
  v_topic_codes JSONB := COALESCE(p_payload -> 'topicCodes', '[]'::JSONB);
  v_existing_question public.questions%ROWTYPE;
  v_opt JSONB;
  v_opt_idx INT := 0;
  v_correct_count INT := 0;
  v_topic_id TEXT;
  v_topic_code TEXT;
  v_resolved_topic_id UUID;
BEGIN
  PERFORM public.private_require_admin(p_token);

  BEGIN
    v_id := NULLIF(trim(COALESCE(p_payload ->> 'id', '')), '')::UUID;
    v_axis_id := NULLIF(trim(COALESCE(p_payload ->> 'axisId', '')), '')::UUID;
    v_type := NULLIF(trim(COALESCE(p_payload ->> 'type', '')), '')::public.question_type;
  EXCEPTION
    WHEN invalid_text_representation OR data_exception THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Identificador ou tipo da questão inválido.';
  END;

  IF v_axis_id IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Eixo de Conhecimento da questão é obrigatório.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.knowledge_axes ka WHERE ka.id = v_axis_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado.';
  END IF;

  IF v_type IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Tipo da questão inválido (use MULTIPLE_CHOICE ou TRUE_FALSE).';
  END IF;

  IF length(v_prompt) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: O enunciado da questão é obrigatório.';
  END IF;

  IF jsonb_typeof(v_options) <> 'array' OR jsonb_array_length(v_options) < 2 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: A questão precisa ter pelo menos 2 alternativas.';
  END IF;

  SELECT COUNT(*)
  INTO v_correct_count
  FROM jsonb_array_elements(v_options) AS opt
  WHERE COALESCE((opt ->> 'isCorrect')::BOOLEAN, FALSE) = TRUE;

  IF v_correct_count <> 1 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: A questão deve ter exatamente 1 alternativa correta.';
  END IF;

  IF v_id IS NOT NULL THEN
    SELECT *
    INTO v_existing_question
    FROM public.questions
    WHERE id = v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Questão não encontrada.';
    END IF;

    IF v_existing_question.axis_id <> v_axis_id AND EXISTS (
      SELECT 1
      FROM public.activity_questions aq
      JOIN public.activities act ON act.id = aq.activity_id
      WHERE aq.question_id = v_id
        AND act.axis_id = v_existing_question.axis_id
    ) THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Não é possível alterar o Eixo de uma questão já vinculada a atividades do eixo original.';
    END IF;

    UPDATE public.questions
    SET axis_id = v_axis_id,
        type = v_type,
        prompt_markdown = v_prompt,
        image_url = v_image_url,
        explanation_markdown = v_explanation
    WHERE id = v_id;

    DELETE FROM public.question_options WHERE question_id = v_id;
    DELETE FROM public.question_topics WHERE question_id = v_id;
  ELSE
    INSERT INTO public.questions (
      axis_id,
      type,
      prompt_markdown,
      image_url,
      explanation_markdown
    )
    VALUES (
      v_axis_id,
      v_type,
      v_prompt,
      v_image_url,
      v_explanation
    )
    RETURNING id INTO v_id;
  END IF;

  FOR v_opt IN SELECT value FROM jsonb_array_elements(v_options) LOOP
    v_opt_idx := v_opt_idx + 1;
    INSERT INTO public.question_options (question_id, text, is_correct, order_index)
    VALUES (
      v_id,
      trim(COALESCE(v_opt ->> 'text', '')),
      COALESCE((v_opt ->> 'isCorrect')::BOOLEAN, FALSE),
      COALESCE(NULLIF(v_opt ->> 'orderIndex', '')::INT, v_opt_idx)
    );
  END LOOP;

  IF jsonb_typeof(v_topic_ids) = 'array' THEN
    FOR v_topic_id IN SELECT jsonb_array_elements_text(v_topic_ids) LOOP
      IF length(trim(v_topic_id)) > 0 THEN
        BEGIN
          v_resolved_topic_id := trim(v_topic_id)::UUID;
        EXCEPTION
          WHEN invalid_text_representation THEN
            RAISE EXCEPTION 'VALIDATION_ERROR: Identificador de tópico inválido.';
        END;

        INSERT INTO public.question_topics (question_id, topic_id)
        SELECT v_id, t.id
        FROM public.topics t
        WHERE t.id = v_resolved_topic_id
          AND t.axis_id = v_axis_id
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  IF jsonb_typeof(v_topic_codes) = 'array' THEN
    FOR v_topic_code IN SELECT jsonb_array_elements_text(v_topic_codes) LOOP
      IF length(trim(v_topic_code)) > 0 THEN
        SELECT t.id
        INTO v_resolved_topic_id
        FROM public.topics t
        WHERE t.axis_id = v_axis_id
          AND (lower(COALESCE(t.code, '')) = lower(trim(v_topic_code)) OR lower(t.name) = lower(trim(v_topic_code)))
        LIMIT 1;

        IF v_resolved_topic_id IS NOT NULL THEN
          INSERT INTO public.question_topics (question_id, topic_id)
          VALUES (v_id, v_resolved_topic_id)
          ON CONFLICT DO NOTHING;
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('id', v_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_delete_question(p_token TEXT, p_question_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  PERFORM public.private_require_admin(p_token);
  DELETE FROM public.questions WHERE id = p_question_id;
  RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_import_questions_batch(
  p_token TEXT,
  p_axis_id UUID,
  p_questions JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_item JSONB;
  v_count INT := 0;
BEGIN
  PERFORM public.private_require_admin(p_token);

  FOR v_item IN SELECT value FROM jsonb_array_elements(COALESCE(p_questions, '[]'::JSONB)) LOOP
    PERFORM public.admin_upsert_question(
      p_token,
      v_item || jsonb_build_object('axisId', p_axis_id::TEXT)
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('importedCount', v_count);
END;
$fn$;

-- 5. Atividades
CREATE OR REPLACE FUNCTION public.admin_list_activities(
  p_token TEXT,
  p_axis_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_activities JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'axisId', a.axis_id,
        'title', a.title,
        'description', a.description,
        'mode', a.mode,
        'maxAttempts', a.max_attempts,
        'startsAt', a.starts_at,
        'endsAt', a.ends_at,
        'gradePolicy', a.grade_policy,
        'feedbackPolicy', a.feedback_policy,
        'shuffleQuestions', a.shuffle_questions,
        'shuffleOptions', a.shuffle_options,
        'published', a.published,
        'createdAt', a.created_at,
        'questionIds', COALESCE(
          (
            SELECT jsonb_agg(aq.question_id ORDER BY aq.order_index, aq.question_id)
            FROM public.activity_questions aq
            WHERE aq.activity_id = a.id
          ),
          '[]'::JSONB
        ),
        'attemptCount', (SELECT COUNT(*) FROM public.attempts atp WHERE atp.activity_id = a.id)
      )
      ORDER BY a.created_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_activities
  FROM public.activities a
  WHERE a.axis_id = p_axis_id;

  RETURN v_activities;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_upsert_activity(
  p_token TEXT,
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_id UUID;
  v_axis_id UUID;
  v_title TEXT := trim(COALESCE(p_payload ->> 'title', ''));
  v_desc TEXT := NULLIF(trim(COALESCE(p_payload ->> 'description', '')), '');
  v_mode public.activity_mode := 'PRACTICE';
  v_max_attempts INT := NULL;
  v_starts_at TIMESTAMPTZ := NULL;
  v_ends_at TIMESTAMPTZ := NULL;
  v_grade_policy public.grade_policy := 'HIGHEST';
  v_feedback_policy public.feedback_policy := 'IMMEDIATE';
  v_shuffle_q BOOLEAN := TRUE;
  v_shuffle_o BOOLEAN := TRUE;
  v_published BOOLEAN := FALSE;
  v_question_ids JSONB := COALESCE(p_payload -> 'questionIds', '[]'::JSONB);
  v_qid TEXT;
  v_qid_uuid UUID;
  v_valid_qids UUID[] := ARRAY[]::UUID[];
  v_idx INT := 0;
BEGIN
  PERFORM public.private_require_admin(p_token);

  BEGIN
    v_id := NULLIF(trim(COALESCE(p_payload ->> 'id', '')), '')::UUID;
    v_axis_id := NULLIF(trim(COALESCE(p_payload ->> 'axisId', '')), '')::UUID;
    v_mode := COALESCE(
      NULLIF(trim(COALESCE(p_payload ->> 'mode', '')), '')::public.activity_mode,
      'PRACTICE'
    );
    v_max_attempts := NULLIF(trim(COALESCE(p_payload ->> 'maxAttempts', '')), '')::INT;
    v_starts_at := NULLIF(trim(COALESCE(p_payload ->> 'startsAt', '')), '')::TIMESTAMPTZ;
    v_ends_at := NULLIF(trim(COALESCE(p_payload ->> 'endsAt', '')), '')::TIMESTAMPTZ;
    v_grade_policy := COALESCE(
      NULLIF(trim(COALESCE(p_payload ->> 'gradePolicy', '')), '')::public.grade_policy,
      'HIGHEST'
    );
    v_feedback_policy := COALESCE(
      NULLIF(trim(COALESCE(p_payload ->> 'feedbackPolicy', '')), '')::public.feedback_policy,
      'IMMEDIATE'
    );
    v_shuffle_q := COALESCE((p_payload ->> 'shuffleQuestions')::BOOLEAN, TRUE);
    v_shuffle_o := COALESCE((p_payload ->> 'shuffleOptions')::BOOLEAN, TRUE);
    v_published := COALESCE((p_payload ->> 'published')::BOOLEAN, FALSE);
  EXCEPTION
    WHEN invalid_text_representation OR data_exception THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Parâmetros da atividade em formato inválido.';
  END;

  IF v_axis_id IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Eixo de Conhecimento da atividade é obrigatório.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.knowledge_axes ka WHERE ka.id = v_axis_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado.';
  END IF;

  IF length(v_title) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Título da atividade é obrigatório.';
  END IF;

  IF v_starts_at IS NOT NULL AND v_ends_at IS NOT NULL AND v_starts_at >= v_ends_at THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: A data de início deve ser anterior à data de encerramento.';
  END IF;

  IF v_max_attempts IS NOT NULL AND v_max_attempts < 1 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: O limite de tentativas deve ser pelo menos 1.';
  END IF;

  IF v_mode = 'GRADED' AND v_feedback_policy = 'IMMEDIATE' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Atividades avaliativas não podem usar feedback imediato.';
  END IF;

  IF jsonb_typeof(v_question_ids) <> 'array' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: A lista de questões da atividade deve ser um array.';
  END IF;

  FOR v_qid IN SELECT jsonb_array_elements_text(v_question_ids) LOOP
    IF length(trim(v_qid)) > 0 THEN
      BEGIN
        v_qid_uuid := trim(v_qid)::UUID;
      EXCEPTION
        WHEN invalid_text_representation THEN
          RAISE EXCEPTION 'VALIDATION_ERROR: Identificador de questão inválido.';
      END;

      IF NOT EXISTS (
        SELECT 1
        FROM public.questions q
        WHERE q.id = v_qid_uuid
          AND q.axis_id = v_axis_id
      ) THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Todas as questões da atividade devem pertencer ao mesmo Eixo de Conhecimento.';
      END IF;

      IF NOT (v_qid_uuid = ANY(v_valid_qids)) THEN
        v_valid_qids := array_append(v_valid_qids, v_qid_uuid);
      END IF;
    END IF;
  END LOOP;

  IF v_published AND COALESCE(array_length(v_valid_qids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Adicione pelo menos 1 questão antes de publicar a atividade.';
  END IF;

  IF v_id IS NOT NULL THEN
    UPDATE public.activities
    SET axis_id = v_axis_id,
        title = v_title,
        description = v_desc,
        mode = v_mode,
        max_attempts = v_max_attempts,
        starts_at = v_starts_at,
        ends_at = v_ends_at,
        grade_policy = v_grade_policy,
        feedback_policy = v_feedback_policy,
        shuffle_questions = v_shuffle_q,
        shuffle_options = v_shuffle_o,
        published = v_published
    WHERE id = v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Atividade não encontrada.';
    END IF;

    DELETE FROM public.activity_questions WHERE activity_id = v_id;
  ELSE
    INSERT INTO public.activities (
      axis_id,
      title,
      description,
      mode,
      max_attempts,
      starts_at,
      ends_at,
      grade_policy,
      feedback_policy,
      shuffle_questions,
      shuffle_options,
      published
    )
    VALUES (
      v_axis_id,
      v_title,
      v_desc,
      v_mode,
      v_max_attempts,
      v_starts_at,
      v_ends_at,
      v_grade_policy,
      v_feedback_policy,
      v_shuffle_q,
      v_shuffle_o,
      v_published
    )
    RETURNING id INTO v_id;
  END IF;

  FOREACH v_qid_uuid IN ARRAY v_valid_qids LOOP
    v_idx := v_idx + 1;
    INSERT INTO public.activity_questions (activity_id, question_id, order_index)
    VALUES (v_id, v_qid_uuid, v_idx)
    ON CONFLICT DO NOTHING;
  END LOOP;

  RETURN jsonb_build_object('id', v_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_delete_activity(p_token TEXT, p_activity_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  PERFORM public.private_require_admin(p_token);
  DELETE FROM public.activities WHERE id = p_activity_id;
  RETURN jsonb_build_object('ok', TRUE);
END;
$fn$;

-- 6. Relatorios: Boletim e Diagnostico Consolidado por Eixo de Conhecimento
CREATE OR REPLACE FUNCTION public.admin_get_reports(
  p_token TEXT,
  p_axis_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_axis public.knowledge_axes%ROWTYPE;
  v_activities JSONB;
  v_rows JSONB;
  v_topics JSONB;
  v_answers JSONB;
BEGIN
  PERFORM public.private_require_admin(p_token);

  SELECT * INTO v_axis FROM public.knowledge_axes WHERE id = p_axis_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Eixo de Conhecimento não encontrado.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'title', a.title,
        'gradePolicy', a.grade_policy
      )
      ORDER BY a.created_at ASC
    ),
    '[]'::JSONB
  )
  INTO v_activities
  FROM public.activities a
  WHERE a.axis_id = p_axis_id
    AND a.mode = 'GRADED'
    AND a.published = TRUE;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'studentId', u.id,
        'username', u.username,
        'displayName', u.display_name,
        'grades', COALESCE(
          (
            SELECT jsonb_object_agg(
              a.id::TEXT,
              public.private_resolve_activity_grade(u.id, a.id, a.grade_policy)
            )
            FROM public.activities a
            WHERE a.axis_id = p_axis_id
              AND a.mode = 'GRADED'
              AND a.published = TRUE
          ),
          '{}'::JSONB
        ),
        'average', (
          SELECT ROUND(
            AVG(public.private_resolve_activity_grade(u.id, a.id, a.grade_policy)),
            2
          )
          FROM public.activities a
          WHERE a.axis_id = p_axis_id
            AND a.mode = 'GRADED'
            AND a.published = TRUE
        ),
        'axisXp', public.private_compute_axis_xp(u.id, p_axis_id, NULL),
        'currentStreak', COALESCE((public.private_compute_student_gamification(u.id) ->> 'currentStreak')::INT, 0),
        'completedReviews', (
          SELECT COUNT(*)::INT
          FROM public.review_sessions rs
          WHERE rs.user_id = u.id
            AND rs.axis_id = p_axis_id
            AND rs.status = 'COMPLETED'
            AND EXISTS (
              SELECT 1
              FROM public.review_answers ra
              WHERE ra.session_id = rs.id
            )
        ),
        'lastStudyAt', (public.private_compute_student_gamification(u.id) ->> 'lastStudyAt'),
        'isPassing', (
          SELECT CASE
            WHEN AVG(public.private_resolve_activity_grade(u.id, a.id, a.grade_policy)) IS NULL THEN NULL
            ELSE ROUND(AVG(public.private_resolve_activity_grade(u.id, a.id, a.grade_policy)), 2) >= v_axis.passing_grade
          END
          FROM public.activities a
          WHERE a.axis_id = p_axis_id
            AND a.mode = 'GRADED'
            AND a.published = TRUE
        )
      )
      ORDER BY u.display_name, u.username
    ),
    '[]'::JSONB
  )
  INTO v_rows
  FROM public.axis_enrollments ae
  JOIN public.users u ON u.id = ae.user_id
  WHERE ae.axis_id = p_axis_id
    AND u.role = 'STUDENT';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'axisId', t.axis_id,
        'parentTopicId', t.parent_topic_id,
        'code', t.code,
        'name', t.name,
        'orderIndex', t.order_index
      )
      ORDER BY t.order_index, COALESCE(t.code, ''), t.name
    ),
    '[]'::JSONB
  )
  INTO v_topics
  FROM public.topics t
  WHERE t.axis_id = p_axis_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'studentId', atp.user_id,
        'questionId', q.id,
        'axisId', q.axis_id,
        'isCorrect', COALESCE(aa.is_correct, FALSE),
        'topicIds', COALESCE(
          (
            SELECT jsonb_agg(qt.topic_id)
            FROM public.question_topics qt
            WHERE qt.question_id = q.id
          ),
          '[]'::JSONB
        )
      )
    ),
    '[]'::JSONB
  )
  INTO v_answers
  FROM public.attempt_answers aa
  JOIN public.attempts atp ON atp.id = aa.attempt_id AND atp.status = 'SUBMITTED'
  JOIN public.questions q ON q.id = aa.question_id
  WHERE q.axis_id = p_axis_id;

  RETURN jsonb_build_object(
    'axis', jsonb_build_object(
      'id', v_axis.id,
      'code', v_axis.code,
      'name', v_axis.name,
      'passingGrade', v_axis.passing_grade
    ),
    'gradedActivities', v_activities,
    'students', v_rows,
    'topics', v_topics,
    'answers', v_answers
  );
END;
$fn$;

-- -----------------------------------------------------------------------------
-- Permissoes de execucao das RPCs
-- -----------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.student_get_dashboard(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_enroll_axis(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_unenroll_axis(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_get_axis_detail(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_start_attempt(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_save_answer(TEXT, UUID, UUID, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_submit_attempt(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_get_attempt_result(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_get_diagnostics(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_toggle_ranking_opt_in(TEXT, UUID, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_get_axis_ranking(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_start_review_session(TEXT, UUID, INT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_answer_review_question(TEXT, UUID, UUID, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_complete_review_session(TEXT, UUID) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_get_dashboard(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_axes(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_axis(TEXT, UUID, TEXT, TEXT, TEXT, NUMERIC, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_axis(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_axis_detail(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_topic(TEXT, UUID, UUID, UUID, TEXT, TEXT, INT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_topic(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_student(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_students_batch(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_students(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_student_active(TEXT, UUID, BOOLEAN) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_student(TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_student(TEXT, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_student(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_questions(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_question(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_question(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_import_questions_batch(TEXT, UUID, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_activities(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_activity(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_activity(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_reports(TEXT, UUID) TO anon, authenticated;

-- >>> supabase\migrations\004_storage.sql
-- =============================================================================
-- Sala do Templo (time-chamber) — 004_storage.sql
-- Bucket question-images com leitura publica e escrita restrita ao ADMIN
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'question-images',
  'question-images',
  TRUE,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.private_is_admin_storage_request()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_headers JSONB;
  v_token TEXT;
BEGIN
  v_headers := COALESCE(
    NULLIF(current_setting('request.headers', TRUE), ''),
    '{}'
  )::JSONB;
  v_token := trim(COALESCE(v_headers ->> 'x-session-token', ''));

  IF length(v_token) = 0 THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_sessions s
    JOIN public.users u ON u.id = s.user_id
    WHERE s.token = v_token
      AND s.expires_at > now()
      AND u.active = TRUE
      AND u.role = 'ADMIN'
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.private_is_admin_storage_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.private_is_admin_storage_request() TO anon, authenticated;

DROP POLICY IF EXISTS "question_images_public_read" ON storage.objects;
CREATE POLICY "question_images_public_read"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'question-images');

DROP POLICY IF EXISTS "question_images_admin_insert" ON storage.objects;
CREATE POLICY "question_images_admin_insert"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  );

DROP POLICY IF EXISTS "question_images_admin_update" ON storage.objects;
CREATE POLICY "question_images_admin_update"
  ON storage.objects
  FOR UPDATE
  TO anon, authenticated
  USING (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  )
  WITH CHECK (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  );

DROP POLICY IF EXISTS "question_images_admin_delete" ON storage.objects;
CREATE POLICY "question_images_admin_delete"
  ON storage.objects
  FOR DELETE
  TO anon, authenticated
  USING (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  );

-- >>> supabase\seed.sql
-- =============================================================================
-- Sala do Templo (time-chamber) — seed.sql
-- Conta inicial admin + 2 Eixos de Conhecimento de exemplo (idempotente)
-- IMPORTANTE: altere o PIN inicial '123456' apos o primeiro login em /#/login.
-- =============================================================================

DO $$
DECLARE
  v_axis1_id UUID;
  v_axis2_id UUID;
  v_topic_root_id UUID;
  v_topic_sub1_id UUID;
  v_topic_sub2_id UUID;
  v_bd_root_id UUID;
  v_q1_id UUID;
  v_q2_id UUID;
  v_act_id UUID;
BEGIN
  -- 1. Conta inicial do administrador
  INSERT INTO public.users (username, display_name, password_hash, role, active)
  VALUES (
    'admin',
    'Administrador',
    extensions.crypt('123456', extensions.gen_salt('bf', 10)),
    'ADMIN',
    TRUE
  )
  ON CONFLICT (username) DO NOTHING;

  -- 2. Eixo de Conhecimento 1 (com topicos, questoes e treino inicial)
  INSERT INTO public.knowledge_axes (code, name, description, passing_grade, published)
  VALUES (
    'LOG-01',
    'Lógica de Programação',
    'Fundamentos de algoritmos, estruturas de controle e raciocínio lógico.',
    7.0,
    TRUE
  )
  ON CONFLICT (name) DO NOTHING;

  SELECT id INTO v_axis1_id
  FROM public.knowledge_axes
  WHERE name = 'Lógica de Programação'
  LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.topics WHERE axis_id = v_axis1_id) THEN
    INSERT INTO public.topics (axis_id, parent_topic_id, code, name, order_index)
    VALUES (v_axis1_id, NULL, '1', 'Fundamentos de Algoritmos', 1)
    RETURNING id INTO v_topic_root_id;

    INSERT INTO public.topics (axis_id, parent_topic_id, code, name, order_index)
    VALUES (v_axis1_id, v_topic_root_id, '1.1', 'Variáveis e Tipos de Dados', 2)
    RETURNING id INTO v_topic_sub1_id;

    INSERT INTO public.topics (axis_id, parent_topic_id, code, name, order_index)
    VALUES (v_axis1_id, v_topic_root_id, '1.2', 'Estruturas Condicionais e Laços', 3)
    RETURNING id INTO v_topic_sub2_id;
  ELSE
    SELECT id INTO v_topic_sub1_id
    FROM public.topics
    WHERE axis_id = v_axis1_id
    ORDER BY order_index
    LIMIT 1;
    v_topic_sub2_id := v_topic_sub1_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.questions WHERE axis_id = v_axis1_id) THEN
    INSERT INTO public.questions (
      axis_id,
      type,
      prompt_markdown,
      explanation_markdown
    )
    VALUES (
      v_axis1_id,
      'MULTIPLE_CHOICE',
      E'Analise o trecho de código abaixo:\n\n```js\nlet total = 0;\nfor (let i = 1; i <= 3; i++) {\n  total += i;\n}\n```\n\nQual será o valor final armazenado em `total`?',
      'O laço soma `1 + 2 + 3`, resultando em `6`.'
    )
    RETURNING id INTO v_q1_id;

    INSERT INTO public.question_options (question_id, text, is_correct, order_index)
    VALUES
      (v_q1_id, '3', FALSE, 1),
      (v_q1_id, '5', FALSE, 2),
      (v_q1_id, '6', TRUE, 3),
      (v_q1_id, '10', FALSE, 4);

    INSERT INTO public.question_topics (question_id, topic_id)
    VALUES (v_q1_id, v_topic_sub2_id);

    INSERT INTO public.questions (
      axis_id,
      type,
      prompt_markdown,
      explanation_markdown
    )
    VALUES (
      v_axis1_id,
      'TRUE_FALSE',
      'Em linguagens fortemente tipadas, uma variável declarada como `boolean` armazena apenas valores lógicos (`true` ou `false`).',
      'Correto: o tipo booleano representa apenas dois estados lógicos possíveis.'
    )
    RETURNING id INTO v_q2_id;

    INSERT INTO public.question_options (question_id, text, is_correct, order_index)
    VALUES
      (v_q2_id, 'Verdadeiro', TRUE, 1),
      (v_q2_id, 'Falso', FALSE, 2);

    INSERT INTO public.question_topics (question_id, topic_id)
    VALUES (v_q2_id, v_topic_sub1_id);

    INSERT INTO public.activities (
      axis_id,
      title,
      description,
      mode,
      grade_policy,
      feedback_policy,
      shuffle_questions,
      shuffle_options,
      published
    )
    VALUES (
      v_axis1_id,
      'Treino Inicial — Lógica de Programação',
      'Lista de aquecimento para validar a plataforma Sala do Templo.',
      'PRACTICE',
      'HIGHEST',
      'IMMEDIATE',
      TRUE,
      TRUE,
      TRUE
    )
    RETURNING id INTO v_act_id;

    INSERT INTO public.activity_questions (activity_id, question_id, order_index)
    VALUES
      (v_act_id, v_q1_id, 1),
      (v_act_id, v_q2_id, 2);
  END IF;

  -- 3. Eixo de Conhecimento 2 (disponivel no catalogo para inscricao livre)
  INSERT INTO public.knowledge_axes (code, name, description, passing_grade, published)
  VALUES (
    'BD-01',
    'Fundamentos de Banco de Dados',
    'Modelagem relacional, consultas SQL e integridade de dados.',
    7.0,
    TRUE
  )
  ON CONFLICT (name) DO NOTHING;

  SELECT id INTO v_axis2_id
  FROM public.knowledge_axes
  WHERE name = 'Fundamentos de Banco de Dados'
  LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.topics WHERE axis_id = v_axis2_id) THEN
    INSERT INTO public.topics (axis_id, parent_topic_id, code, name, order_index)
    VALUES (v_axis2_id, NULL, '1', 'Modelagem Relacional', 1)
    RETURNING id INTO v_bd_root_id;

    INSERT INTO public.topics (axis_id, parent_topic_id, code, name, order_index)
    VALUES (v_axis2_id, v_bd_root_id, '1.1', 'Chaves Primárias e Estrangeiras', 2);
  END IF;
END
$$;

-- =============================================================================
-- Sala do Templo (time-chamber) — 002_auth_and_rls.sql
-- RLS restritivo em todas as 13 tabelas + autenticacao e auto-cadastro via RPC
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Ativar RLS em TODAS as 13 tabelas public.* sem politicas permissivas para anon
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

-- 1. Auto-cadastro de estudante (sem e-mail/CPF) com emissao imediata de sessao
CREATE OR REPLACE FUNCTION public.auth_register(
  p_username TEXT,
  p_display_name TEXT,
  p_pin TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_username TEXT := lower(trim(COALESCE(p_username, '')));
  v_display_name TEXT := trim(COALESCE(p_display_name, ''));
  v_pin TEXT := trim(COALESCE(p_pin, ''));
  v_user public.users%ROWTYPE;
  v_token TEXT;
BEGIN
  IF v_username !~ '^[a-z0-9][a-z0-9._-]{2,31}$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Nome de usuário inválido. Use de 3 a 32 caracteres (letras minúsculas, números, ., _ ou -).';
  END IF;

  IF length(v_display_name) < 2 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Informe seu nome ou apelido (mínimo 2 caracteres).';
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

-- 2. Login unico (Nome de usuario + PIN) com rate limit em login_attempts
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

-- 3. Restaurar sessao atual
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

-- 4. Encerrar sessao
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

-- 5. Trocar o proprio PIN logado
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

-- 6. Reset de PIN de estudante pelo administrador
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

GRANT EXECUTE ON FUNCTION public.auth_register(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_me(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_change_password(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_student_pin(TEXT, UUID) TO anon, authenticated;

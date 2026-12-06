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
        'pendingCount', COALESCE(ast.pending_count, 0)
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
    'pendingActivities', v_pending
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
BEGIN
  v_user := public.private_require_student(p_token);

  IF NOT public.student_can_access_axis(v_user.id, p_axis_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Inscreva-se neste Eixo de Conhecimento para acessá-lo.';
  END IF;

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
    'answers', v_saved_answers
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
  v_axis public.knowledge_axes%ROWTYPE;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Nome do Eixo de Conhecimento é obrigatório.';
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.knowledge_axes
    SET code = v_code,
        name = v_name,
        description = NULLIF(trim(COALESCE(p_description, '')), ''),
        passing_grade = COALESCE(p_passing_grade, 7.0),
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
      COALESCE(p_passing_grade, 7.0),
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
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Nome do tópico é obrigatório.';
  END IF;

  IF p_id IS NOT NULL AND p_parent_topic_id = p_id THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Um tópico não pode ser pai de si mesmo.';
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
  v_id UUID := NULLIF(trim(COALESCE(p_payload ->> 'id', '')), '')::UUID;
  v_axis_id UUID := (p_payload ->> 'axisId')::UUID;
  v_type public.question_type := (p_payload ->> 'type')::public.question_type;
  v_prompt TEXT := trim(COALESCE(p_payload ->> 'promptMarkdown', ''));
  v_image_url TEXT := NULLIF(trim(COALESCE(p_payload ->> 'imageUrl', '')), '');
  v_explanation TEXT := NULLIF(trim(COALESCE(p_payload ->> 'explanationMarkdown', '')), '');
  v_options JSONB := COALESCE(p_payload -> 'options', '[]'::JSONB);
  v_topic_ids JSONB := COALESCE(p_payload -> 'topicIds', '[]'::JSONB);
  v_topic_codes JSONB := COALESCE(p_payload -> 'topicCodes', '[]'::JSONB);
  v_opt JSONB;
  v_opt_idx INT := 0;
  v_correct_count INT := 0;
  v_topic_id TEXT;
  v_topic_code TEXT;
  v_resolved_topic_id UUID;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF length(v_prompt) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: O enunciado da questão é obrigatório.';
  END IF;

  IF jsonb_array_length(v_options) < 2 THEN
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
    UPDATE public.questions
    SET axis_id = v_axis_id,
        type = v_type,
        prompt_markdown = v_prompt,
        image_url = v_image_url,
        explanation_markdown = v_explanation
    WHERE id = v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Questão não encontrada.';
    END IF;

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

  FOR v_topic_id IN SELECT jsonb_array_elements_text(v_topic_ids) LOOP
    IF length(trim(v_topic_id)) > 0 THEN
      INSERT INTO public.question_topics (question_id, topic_id)
      VALUES (v_id, v_topic_id::UUID)
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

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
  v_id UUID := NULLIF(trim(COALESCE(p_payload ->> 'id', '')), '')::UUID;
  v_axis_id UUID := (p_payload ->> 'axisId')::UUID;
  v_title TEXT := trim(COALESCE(p_payload ->> 'title', ''));
  v_desc TEXT := NULLIF(trim(COALESCE(p_payload ->> 'description', '')), '');
  v_mode public.activity_mode := COALESCE(
    NULLIF(p_payload ->> 'mode', '')::public.activity_mode,
    'PRACTICE'
  );
  v_max_attempts INT := NULLIF(trim(COALESCE(p_payload ->> 'maxAttempts', '')), '')::INT;
  v_starts_at TIMESTAMPTZ := NULLIF(trim(COALESCE(p_payload ->> 'startsAt', '')), '')::TIMESTAMPTZ;
  v_ends_at TIMESTAMPTZ := NULLIF(trim(COALESCE(p_payload ->> 'endsAt', '')), '')::TIMESTAMPTZ;
  v_grade_policy public.grade_policy := COALESCE(
    NULLIF(p_payload ->> 'gradePolicy', '')::public.grade_policy,
    'HIGHEST'
  );
  v_feedback_policy public.feedback_policy := COALESCE(
    NULLIF(p_payload ->> 'feedbackPolicy', '')::public.feedback_policy,
    'IMMEDIATE'
  );
  v_shuffle_q BOOLEAN := COALESCE((p_payload ->> 'shuffleQuestions')::BOOLEAN, TRUE);
  v_shuffle_o BOOLEAN := COALESCE((p_payload ->> 'shuffleOptions')::BOOLEAN, TRUE);
  v_published BOOLEAN := COALESCE((p_payload ->> 'published')::BOOLEAN, FALSE);
  v_question_ids JSONB := COALESCE(p_payload -> 'questionIds', '[]'::JSONB);
  v_qid TEXT;
  v_idx INT := 0;
BEGIN
  PERFORM public.private_require_admin(p_token);

  IF length(v_title) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Título da atividade é obrigatório.';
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

  FOR v_qid IN SELECT jsonb_array_elements_text(v_question_ids) LOOP
    v_idx := v_idx + 1;
    IF length(trim(v_qid)) > 0 THEN
      INSERT INTO public.activity_questions (activity_id, question_id, order_index)
      VALUES (v_id, v_qid::UUID, v_idx)
      ON CONFLICT DO NOTHING;
    END IF;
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
    AND a.mode = 'GRADED';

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
        ),
        'isPassing', (
          SELECT CASE
            WHEN AVG(public.private_resolve_activity_grade(u.id, a.id, a.grade_policy)) IS NULL THEN NULL
            ELSE ROUND(AVG(public.private_resolve_activity_grade(u.id, a.id, a.grade_policy)), 2) >= v_axis.passing_grade
          END
          FROM public.activities a
          WHERE a.axis_id = p_axis_id
            AND a.mode = 'GRADED'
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

GRANT EXECUTE ON FUNCTION public.admin_get_dashboard(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_axes(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_axis(TEXT, UUID, TEXT, TEXT, TEXT, NUMERIC, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_axis(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_axis_detail(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_topic(TEXT, UUID, UUID, UUID, TEXT, TEXT, INT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_topic(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_student(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_students(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_student_active(TEXT, UUID, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_student(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_questions(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_question(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_question(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_import_questions_batch(TEXT, UUID, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_activities(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_activity(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_activity(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_reports(TEXT, UUID) TO anon, authenticated;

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

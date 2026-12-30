import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");

function readSql(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("Migrations e RPCs SQL do Supabase — invariantes", () => {
  const schemaSql = readSql("supabase/migrations/001_schema.sql");
  const authRlsSql = readSql("supabase/migrations/002_auth_and_rls.sql");
  const domainRpcsSql = readSql("supabase/migrations/003_domain_rpcs.sql");
  const storageSql = readSql("supabase/migrations/004_storage.sql");
  const seedSql = readSql("supabase/seed.sql");
  const fullSetupSql = readSql("supabase/full_setup.sql");

  it("cria as 15 tabelas orientadas a Eixos de Conhecimento sem entidades escolares nem colunas PII", () => {
    const tableMatches = [...schemaSql.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z_]+)/g)];
    const tableNames = tableMatches.map((m) => m[1]);

    expect(tableNames).toHaveLength(15);
    expect(tableNames).toContain("knowledge_axes");
    expect(tableNames).toContain("axis_enrollments");
    expect(tableNames).toContain("review_sessions");
    expect(tableNames).toContain("review_answers");
    expect(tableNames).not.toContain("courses");
    expect(tableNames).not.toContain("class_groups");
    expect(tableNames).not.toContain("curricular_units");
    expect(tableNames).not.toContain("technical_capabilities");
    expect(tableNames).not.toContain("modules");

    const forbiddenColumns = [
      /\bemail\b/i,
      /\bcpf\b/i,
      /\bphone\b/i,
      /\btelefone\b/i,
      /\bbirth_date\b/i,
      /\bdata_nascimento\b/i,
    ];

    const ddlWithoutComments = schemaSql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

    for (const pattern of forbiddenColumns) {
      expect(ddlWithoutComments).not.toMatch(pattern);
    }
  });

  it("ativa ENABLE ROW LEVEL SECURITY em todas as 15 tabelas e revoga acesso direto de anon/authenticated", () => {
    const tableMatches = [...schemaSql.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z_]+)/g)];
    const tableNames = tableMatches.map((m) => m[1]);

    for (const table of tableNames) {
      const rlsRegex = new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, "i");
      expect(authRlsSql).toMatch(rlsRegex);
    }

    expect(authRlsSql).toContain(
      "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;",
    );
  });

  it("define SET search_path = public, extensions em todas as funções SECURITY DEFINER", () => {
    const filesToCheck = [authRlsSql, domainRpcsSql, storageSql];

    for (const sql of filesToCheck) {
      const blocks = sql.split(/CREATE OR REPLACE FUNCTION\s+/g).slice(1);
      expect(blocks.length).toBeGreaterThan(0);

      for (const block of blocks) {
        if (block.includes("SECURITY DEFINER")) {
          expect(block).toContain("SET search_path = public, extensions");
        }
      }
    }
  });

  it("garante que student_start_attempt nunca referencia is_correct e student_start_review_session não expõe gabarito", () => {
    const startIdx = domainRpcsSql.indexOf(
      "CREATE OR REPLACE FUNCTION public.student_start_attempt",
    );
    expect(startIdx).toBeGreaterThan(-1);

    const endIdx = domainRpcsSql.indexOf("$fn$;", startIdx);
    expect(endIdx).toBeGreaterThan(startIdx);

    const startAttemptBody = domainRpcsSql.slice(startIdx, endIdx);
    expect(startAttemptBody).not.toMatch(/\bis_correct\b/i);

    const reviewStartIdx = domainRpcsSql.indexOf(
      "CREATE OR REPLACE FUNCTION public.student_start_review_session",
    );
    expect(reviewStartIdx).toBeGreaterThan(-1);
    const reviewEndIdx = domainRpcsSql.indexOf("$fn$;", reviewStartIdx);
    const reviewBody = domainRpcsSql.slice(reviewStartIdx, reviewEndIdx);
    const payloadIdx = reviewBody.indexOf("INTO v_questions_payload");
    expect(payloadIdx).toBeGreaterThan(-1);
    const reviewReturnSection = reviewBody.slice(payloadIdx - 500);
    expect(reviewReturnSection).not.toMatch(/\bisCorrect\b/);
    expect(reviewReturnSection).not.toMatch(/\bcorrectOptionId\b/);
  });

  it("contém todas as RPCs obrigatórias de autenticação, eixos, estudante e administrador (sem auto-cadastro público)", () => {
    const combinedRpcs = `${authRlsSql}\n${domainRpcsSql}`;
    expect(combinedRpcs).not.toContain("auth_register(");

    const requiredFunctions = [
      "auth_login",
      "auth_me",
      "auth_logout",
      "auth_change_password",
      "admin_reset_student_pin",
      "student_can_access_axis",
      "student_get_dashboard",
      "student_enroll_axis",
      "student_unenroll_axis",
      "student_get_axis_detail",
      "student_start_attempt",
      "student_save_answer",
      "student_submit_attempt",
      "student_get_attempt_result",
      "student_get_diagnostics",
      "student_toggle_ranking_opt_in",
      "student_get_axis_ranking",
      "student_start_review_session",
      "student_answer_review_question",
      "student_complete_review_session",
      "admin_get_dashboard",
      "admin_list_axes",
      "admin_upsert_axis",
      "admin_delete_axis",
      "admin_get_axis_detail",
      "admin_upsert_topic",
      "admin_delete_topic",
      "admin_create_student",
      "admin_create_students_batch",
      "admin_list_students",
      "admin_toggle_student_active",
      "admin_update_student",
      "admin_delete_student",
      "admin_list_questions",
      "admin_upsert_question",
      "admin_delete_question",
      "admin_import_questions_batch",
      "admin_list_activities",
      "admin_upsert_activity",
      "admin_delete_activity",
      "admin_get_reports",
    ];

    for (const fn of requiredFunctions) {
      expect(combinedRpcs).toContain(`public.${fn}(`);
    }
  });

  it("mantém full_setup.sql sincronizado com os 5 scripts na ordem correta", () => {
    const parts = [schemaSql, authRlsSql, domainRpcsSql, storageSql, seedSql];
    let lastPos = -1;

    for (const part of parts) {
      const trimmed = part.trim();
      const idx = fullSetupSql.indexOf(trimmed);
      expect(idx).toBeGreaterThan(lastPos);
      lastPos = idx;
    }
  });

  it("reforça invariantes de prazo, feedback imediato privado, revisão sem XP vazio, boletim oficial e edição de estudante", () => {
    const getFunctionBody = (fnName: string): string => {
      const startIdx = domainRpcsSql.indexOf(`CREATE OR REPLACE FUNCTION public.${fnName}`);
      expect(startIdx).toBeGreaterThan(-1);
      const endIdx = domainRpcsSql.indexOf("$fn$;", startIdx);
      expect(endIdx).toBeGreaterThan(startIdx);
      return domainRpcsSql.slice(startIdx, endIdx);
    };

    const saveAnswerBody = getFunctionBody("student_save_answer");
    expect(saveAnswerBody).toContain("v_activity.ends_at");
    expect(saveAnswerBody).toContain("ACTIVITY_CLOSED");

    const immediateFnBody = getFunctionBody("private_get_attempt_immediate_feedback");
    expect(immediateFnBody).toContain("SECURITY DEFINER");
    expect(immediateFnBody).toContain("v_mode <> 'PRACTICE'");
    expect(immediateFnBody).toContain("v_feedback_policy <> 'IMMEDIATE'");
    expect(domainRpcsSql).toContain(
      "REVOKE ALL ON FUNCTION public.private_get_attempt_immediate_feedback(UUID) FROM PUBLIC;",
    );

    const completeReviewBody = getFunctionBody("student_complete_review_session");
    expect(completeReviewBody).toContain("v_answered_count > 0");
    expect(completeReviewBody).toContain("v_xp_earned := 0;");

    const gamificationBody = getFunctionBody("private_compute_student_gamification");
    expect(gamificationBody).toContain("FROM public.review_answers");
    const studyDaysMatch = gamificationBody.match(
      /WITH study_days AS \(([\s\S]*?)\),\s*numbered AS/,
    );
    expect(studyDaysMatch).not.toBeNull();
    expect(studyDaysMatch?.[1]).toContain("public.review_answers");

    const axisXpBody = getFunctionBody("private_compute_axis_xp");
    expect(axisXpBody).toContain("FROM public.review_answers");

    const reportsBody = getFunctionBody("admin_get_reports");
    expect(reportsBody).toContain("a.published = TRUE");
    expect(reportsBody).toContain("FROM public.review_answers");

    expect(domainRpcsSql).toContain(
      "GRANT EXECUTE ON FUNCTION public.admin_update_student(TEXT, UUID, TEXT) TO anon, authenticated;",
    );
  });
});

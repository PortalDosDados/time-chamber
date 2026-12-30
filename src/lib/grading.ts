import type { GradePolicy } from "@/types/domain";

export const DEFAULT_PASSING_GRADE = 7.0;

export interface UnitAverageResult {
  average: number | null;
  isPassing: boolean | null;
  evaluatedCount: number;
  passingGrade: number;
}

/**
 * Arredonda um número para 2 casas decimais evitando imprecisão binária de ponto flutuante.
 */
export function roundToTwo(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Calcula a nota de uma tentativa na escala 0 a 10 com peso igual entre questões.
 */
export function calculateAttemptScore(correctCount: number, totalCount: number): number {
  if (!Number.isFinite(totalCount) || totalCount <= 0) {
    return 0;
  }
  const safeCorrect = Number.isFinite(correctCount) ? correctCount : 0;
  const clampedCorrect = Math.min(Math.max(safeCorrect, 0), totalCount);
  return roundToTwo((clampedCorrect / totalCount) * 10);
}

/**
 * Resolve a nota consolidada de uma atividade com múltiplas tentativas
 * (`HIGHEST` = maior nota; `LATEST` = última tentativa enviada).
 */
export function resolveActivityGrade(
  scores: readonly number[],
  gradePolicy: GradePolicy = "HIGHEST",
): number | null {
  const validScores = scores.filter((score) => Number.isFinite(score));
  if (validScores.length === 0) {
    return null;
  }

  if (gradePolicy === "LATEST") {
    return roundToTwo(validScores[validScores.length - 1]);
  }

  return roundToTwo(Math.max(...validScores));
}

/**
 * Calcula a média aritmética simples do Eixo de Conhecimento entre as atividades avaliadas
 * e verifica aprovação frente à nota de corte padrão (7,0).
 */
export function calculateUnitAverage(
  grades: readonly (number | null | undefined)[],
  passingGrade: number = DEFAULT_PASSING_GRADE,
): UnitAverageResult {
  const validGrades = grades.filter(
    (grade): grade is number => typeof grade === "number" && Number.isFinite(grade),
  );

  if (validGrades.length === 0) {
    return {
      average: null,
      isPassing: null,
      evaluatedCount: 0,
      passingGrade,
    };
  }

  const sum = validGrades.reduce((acc, value) => acc + value, 0);
  const average = roundToTwo(sum / validGrades.length);

  return {
    average,
    isPassing: average >= passingGrade,
    evaluatedCount: validGrades.length,
    passingGrade,
  };
}

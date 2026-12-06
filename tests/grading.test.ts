import { describe, expect, it } from "vitest";
import {
  DEFAULT_PASSING_GRADE,
  calculateAttemptScore,
  calculateUnitAverage,
  resolveActivityGrade,
} from "@/lib/grading";

describe("Motor de notas — grading.ts", () => {
  it("calcula nota na escala 0 a 10 com peso igual entre questões", () => {
    expect(calculateAttemptScore(0, 10)).toBe(0);
    expect(calculateAttemptScore(7, 10)).toBe(7);
    expect(calculateAttemptScore(10, 10)).toBe(10);
    expect(calculateAttemptScore(2, 3)).toBe(6.67);
    expect(calculateAttemptScore(1, 3)).toBe(3.33);
    expect(calculateAttemptScore(5, 0)).toBe(0);
    expect(calculateAttemptScore(15, 10)).toBe(10);
  });

  it("resolve nota da atividade por política HIGHEST ou LATEST", () => {
    const scores = [5.5, 8.75, 6.25];

    expect(resolveActivityGrade(scores, "HIGHEST")).toBe(8.75);
    expect(resolveActivityGrade(scores, "LATEST")).toBe(6.25);
    expect(resolveActivityGrade([], "HIGHEST")).toBeNull();
  });

  it("calcula média aritmética simples da UC e compara com a nota de corte 7,0", () => {
    expect(DEFAULT_PASSING_GRADE).toBe(7.0);

    const passing = calculateUnitAverage([8.0, 6.0, null, 7.0]);
    expect(passing).toEqual({
      average: 7,
      isPassing: true,
      evaluatedCount: 3,
      passingGrade: 7,
    });

    const failing = calculateUnitAverage([6.5, 7.0, 6.9]);
    expect(failing).toEqual({
      average: 6.8,
      isPassing: false,
      evaluatedCount: 3,
      passingGrade: 7,
    });

    const empty = calculateUnitAverage([null, undefined]);
    expect(empty).toEqual({
      average: null,
      isPassing: null,
      evaluatedCount: 0,
      passingGrade: 7,
    });
  });
});

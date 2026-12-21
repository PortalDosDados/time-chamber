import { describe, expect, it } from "vitest";
import {
  XP_PER_LEVEL,
  computeAnswerStreak,
  formatRelativeStudyDate,
  getLevelInfo,
  getUnlockedBadges,
} from "@/lib/gamification";
import type { StudentGamificationSummary } from "@/types/domain";

describe("Gamificação — níveis, XP, conquistas e datas em BRT", () => {
  it("calcula nível, título e progresso na barra de XP corretamente nos limites", () => {
    expect(XP_PER_LEVEL).toBe(200);

    const lvl1 = getLevelInfo(0);
    expect(lvl1).toEqual({
      level: 1,
      title: "Iniciante",
      currentLevelXp: 0,
      nextLevelXp: 200,
      progressPct: 0,
    });

    const edge = getLevelInfo(199);
    expect(edge.level).toBe(1);
    expect(edge.currentLevelXp).toBe(199);
    expect(edge.progressPct).toBe(100);

    const lvl2 = getLevelInfo(200);
    expect(lvl2.level).toBe(2);
    expect(lvl2.title).toBe("Aprendiz");
    expect(lvl2.currentLevelXp).toBe(0);
    expect(lvl2.progressPct).toBe(0);

    const high = getLevelInfo(1500);
    expect(high.level).toBe(8);
    expect(high.title).toBe("Grão-Mestre");
  });

  it("desbloqueia conquistas conforme critérios de ofensiva, XP e revisões", () => {
    const empty: StudentGamificationSummary = {
      totalXp: 0,
      level: 1,
      currentStreak: 0,
      bestStreak: 0,
      studiedToday: false,
      lastStudyAt: null,
      completedAttempts: 0,
      completedReviews: 0,
      totalCorrectAnswers: 0,
    };

    expect(getUnlockedBadges(empty).every((b) => !b.unlocked)).toBe(true);

    const active: StudentGamificationSummary = {
      totalXp: 540,
      level: 3,
      currentStreak: 4,
      bestStreak: 7,
      studiedToday: true,
      lastStudyAt: "2026-12-06T18:00:00Z",
      completedAttempts: 4,
      completedReviews: 3,
      totalCorrectAnswers: 28,
    };

    const badges = getUnlockedBadges(active);
    expect(badges.every((b) => b.unlocked)).toBe(true);
  });

  it("formata data relativa de último estudo no fuso America/Sao_Paulo", () => {
    const ref = new Date("2026-12-06T15:00:00Z"); // 12:00 BRT
    expect(formatRelativeStudyDate(null, ref)).toBe("Nunca estudou");
    expect(formatRelativeStudyDate("2026-12-06T22:00:00Z", ref)).toBe("Hoje");
    expect(formatRelativeStudyDate("2026-12-05T14:00:00Z", ref)).toBe("Ontem");
    expect(formatRelativeStudyDate("2026-12-01T14:00:00Z", ref)).toBe("01/12/2026");
  });

  it("calcula combo atual e melhor combo de acertos seguidos", () => {
    expect(computeAnswerStreak(["q1", "q2", "q3"], {})).toEqual({
      currentStreak: 0,
      bestStreak: 0,
    });

    expect(
      computeAnswerStreak(["q1", "q2", "q3", "q4", "q5"], {
        q1: { isCorrect: true },
        q2: { isCorrect: true },
        q3: { isCorrect: false },
        q4: { isCorrect: true },
      }),
    ).toEqual({
      currentStreak: 1,
      bestStreak: 2,
    });

    expect(
      computeAnswerStreak(["q1", "q2", "q3"], {
        q1: { isCorrect: true },
        q2: { isCorrect: true },
        q3: { isCorrect: true },
      }),
    ).toEqual({
      currentStreak: 3,
      bestStreak: 3,
    });
  });
});

import type { StudentGamificationSummary } from "@/types/domain";

export const XP_PER_LEVEL = 200;

const LEVEL_TITLES = [
  "Iniciante",
  "Aprendiz",
  "Praticante",
  "Especialista",
  "Mestre",
  "Grão-Mestre",
] as const;

export interface LevelInfo {
  level: number;
  title: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
}

export interface GamificationBadge {
  id: string;
  label: string;
  description: string;
  unlocked: boolean;
}

export function getLevelInfo(totalXp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
  const level = Math.floor(safeXp / XP_PER_LEVEL) + 1;
  const currentLevelXp = safeXp % XP_PER_LEVEL;
  const progressPct = Math.min(100, Math.round((currentLevelXp / XP_PER_LEVEL) * 100));
  const titleIndex = Math.min(level - 1, LEVEL_TITLES.length - 1);

  return {
    level,
    title: LEVEL_TITLES[titleIndex],
    currentLevelXp,
    nextLevelXp: XP_PER_LEVEL,
    progressPct,
  };
}

export function getUnlockedBadges(g: StudentGamificationSummary): GamificationBadge[] {
  return [
    {
      id: "first_step",
      label: "Primeiro Passo",
      description: "Conclua sua primeira atividade ou revisão guiada.",
      unlocked: g.completedAttempts + g.completedReviews >= 1,
    },
    {
      id: "streak_3",
      label: "Ritmo Firme",
      description: "Alcance uma ofensiva de 3 dias seguidos estudando.",
      unlocked: g.bestStreak >= 3,
    },
    {
      id: "streak_7",
      label: "Semana Imbatível",
      description: "Alcance uma ofensiva de 7 dias seguidos estudando.",
      unlocked: g.bestStreak >= 7,
    },
    {
      id: "reviewer",
      label: "Mestre da Revisão",
      description: "Conclua 3 ou mais sessões de Revisão Guiada.",
      unlocked: g.completedReviews >= 3,
    },
    {
      id: "xp_500",
      label: "500 XP",
      description: "Acumule pelo menos 500 pontos de experiência.",
      unlocked: g.totalXp >= 500,
    },
    {
      id: "sharp_mind",
      label: "Mente Afiada",
      description: "Acerte 25 ou mais questões na plataforma.",
      unlocked: g.totalCorrectAnswers >= 25,
    },
  ];
}

function toBrtDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatRelativeStudyDate(iso: string | null, referenceDate = new Date()): string {
  if (!iso) return "Nunca estudou";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Data inválida";

  const targetKey = toBrtDateKey(parsed);
  const todayKey = toBrtDateKey(referenceDate);
  const yesterdayDate = new Date(referenceDate.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayKey = toBrtDateKey(yesterdayDate);

  if (targetKey === todayKey) return "Hoje";
  if (targetKey === yesterdayKey) return "Ontem";

  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

export interface AnswerStreakInfo {
  currentStreak: number;
  bestStreak: number;
}

export function computeAnswerStreak(
  questionIds: string[],
  resultsByQuestion: Record<string, { isCorrect: boolean } | undefined>,
): AnswerStreakInfo {
  let running = 0;
  let best = 0;
  let lastAnsweredStreak = 0;

  for (const id of questionIds) {
    const result = resultsByQuestion[id];
    if (!result) continue;
    if (result.isCorrect) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 0;
    }
    lastAnsweredStreak = running;
  }

  return { currentStreak: lastAnsweredStreak, bestStreak: best };
}

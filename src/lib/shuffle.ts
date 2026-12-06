/**
 * Gerador pseudoaleatório determinístico (FNV-1a + Mulberry32) útil para testes e seeds.
 */
export function createSeededRng(seed: number | string): () => number {
  let hash = 2166136261;
  if (typeof seed === "number") {
    hash = Math.imul(hash ^ Math.trunc(seed), 16777619);
  } else {
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }

  let state = hash >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Embaralha um array usando Fisher-Yates sem mutar a entrada original.
 */
export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const result = items.slice();

  for (let i = result.length - 1; i > 0; i -= 1) {
    const raw = rng();
    const bounded = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999) : 0;
    const j = Math.floor(bounded * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }

  return result;
}

export interface ShuffleQuestionSetConfig {
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  rng?: () => number;
}

/**
 * Aplica embaralhamento opcional de questões e de suas alternativas preservando todos os IDs.
 */
export function shuffleQuestionSet<
  TOption extends { id: string },
  TQuestion extends { id: string; options: readonly TOption[] },
>(questions: readonly TQuestion[], config: ShuffleQuestionSetConfig): TQuestion[] {
  const rng = config.rng ?? Math.random;
  const orderedQuestions = config.shuffleQuestions
    ? shuffleArray(questions, rng)
    : questions.slice();

  return orderedQuestions.map((question) => ({
    ...question,
    options: config.shuffleOptions ? shuffleArray(question.options, rng) : question.options.slice(),
  }));
}

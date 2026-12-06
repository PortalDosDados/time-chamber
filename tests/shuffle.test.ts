import { describe, expect, it } from "vitest";
import { createSeededRng, shuffleArray, shuffleQuestionSet } from "@/lib/shuffle";

describe("Embaralhamento Fisher-Yates — shuffle.ts", () => {
  it("preserva conjunto, quantidade e unicidade dos IDs sem mutar o array original", () => {
    const original = ["q-1", "q-2", "q-3", "q-4", "q-5", "q-6"];
    const snapshot = original.slice();

    const shuffled = shuffleArray(original, createSeededRng("sala-do-templo-seed"));

    expect(original).toEqual(snapshot);
    expect(shuffled).toHaveLength(original.length);
    expect(new Set(shuffled)).toEqual(new Set(original));
    expect(shuffled).not.toEqual(original);
  });

  it("produz ordem determinística com a mesma seed e respeita flags de shuffleQuestionSet", () => {
    const questions = [
      {
        id: "q-1",
        options: [{ id: "o-1" }, { id: "o-2" }, { id: "o-3" }, { id: "o-4" }],
      },
      {
        id: "q-2",
        options: [{ id: "o-5" }, { id: "o-6" }, { id: "o-7" }, { id: "o-8" }],
      },
      {
        id: "q-3",
        options: [{ id: "o-9" }, { id: "o-10" }],
      },
    ];

    const first = shuffleQuestionSet(questions, {
      shuffleQuestions: true,
      shuffleOptions: true,
      rng: createSeededRng(42),
    });
    const second = shuffleQuestionSet(questions, {
      shuffleQuestions: true,
      shuffleOptions: true,
      rng: createSeededRng(42),
    });

    expect(first).toEqual(second);
    expect(new Set(first.map((q) => q.id))).toEqual(new Set(["q-1", "q-2", "q-3"]));

    const untouched = shuffleQuestionSet(questions, {
      shuffleQuestions: false,
      shuffleOptions: false,
    });
    expect(untouched).toEqual(questions);
  });
});

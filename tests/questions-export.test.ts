import { describe, expect, it } from "vitest";
import { serializeQuestionsCsv, serializeQuestionsJson } from "@/lib/exporters/questions";
import { parseQuestionsCsv, parseQuestionsJson } from "@/lib/importers/questions";
import type { AdminQuestionDto } from "@/types/domain";

const SAMPLE_QUESTIONS: AdminQuestionDto[] = [
  {
    id: "q-1",
    axisId: "ax-1",
    type: "MULTIPLE_CHOICE",
    promptMarkdown: 'Qual estrutura usa "condição", bloco e repetição?',
    imageUrl: null,
    explanationMarkdown: "O laço while avalia a condição antes de cada iteração.",
    topicIds: ["11111111-1111-4111-8111-111111111111"],
    createdAt: "2026-04-01T10:00:00Z",
    options: [
      { id: "o-1", text: "if", isCorrect: false, orderIndex: 1 },
      { id: "o-2", text: "while", isCorrect: true, orderIndex: 2 },
      { id: "o-3", text: "switch", isCorrect: false, orderIndex: 3 },
    ],
  },
  {
    id: "q-2",
    axisId: "ax-1",
    type: "TRUE_FALSE",
    promptMarkdown: "Um algoritmo deve ser finito.",
    imageUrl: "https://example.com/diagram.png",
    explanationMarkdown: "Finitude é propriedade básica.",
    topicIds: [],
    createdAt: "2026-04-02T10:00:00Z",
    options: [
      { id: "o-4", text: "Verdadeiro", isCorrect: true, orderIndex: 1 },
      { id: "o-5", text: "Falso", isCorrect: false, orderIndex: 2 },
    ],
  },
];

describe("Exportação de questões (JSON/CSV)", () => {
  it("exporta JSON compatível com o importador parseQuestionsJson", () => {
    const topicCodeById = new Map([["11111111-1111-4111-8111-111111111111", "1.2"]]);
    const json = serializeQuestionsJson(SAMPLE_QUESTIONS, topicCodeById);
    const parsed = parseQuestionsJson(json);

    expect(parsed.issues).toEqual([]);
    expect(parsed.questions).toHaveLength(2);
    expect(parsed.questions[0]?.topicCodes).toEqual(["1.2"]);
    expect(parsed.questions[0]?.options.find((o) => o.isCorrect)?.text).toBe("while");
    expect(parsed.questions[1]?.imageUrl).toBe("https://example.com/diagram.png");
  });

  it("exporta CSV escapando vírgulas/aspas e mantendo round-trip com parseQuestionsCsv", () => {
    const topicCodeById = new Map([["11111111-1111-4111-8111-111111111111", "1.2"]]);
    const csv = serializeQuestionsCsv(SAMPLE_QUESTIONS, topicCodeById);
    const parsed = parseQuestionsCsv(csv);

    expect(parsed.issues).toEqual([]);
    expect(parsed.questions).toHaveLength(2);
    expect(parsed.questions[0]?.promptMarkdown).toBe(
      'Qual estrutura usa "condição", bloco e repetição?',
    );
    expect(parsed.questions[0]?.options.find((o) => o.isCorrect)?.text).toBe("while");
    expect(parsed.questions[0]?.topicCodes).toEqual(["1.2"]);
    expect(parsed.questions[1]?.type).toBe("TRUE_FALSE");
  });
});

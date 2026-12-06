import { describe, expect, it } from "vitest";
import {
  buildDiagnosticsReport,
  classifyTrafficLight,
  type DiagnosticAnswerFact,
  type DiagnosticTopicNode,
} from "@/lib/diagnostics";

describe("Motor de diagnóstico hierárquico — diagnostics.ts", () => {
  const axisId = "ax-1";

  const topics: DiagnosticTopicNode[] = [
    { id: "t-1", axisId, parentTopicId: null, code: "1", name: "Hardware", orderIndex: 1 },
    { id: "t-1-1", axisId, parentTopicId: "t-1", code: "1.1", name: "Memórias", orderIndex: 2 },
    {
      id: "t-1-1-1",
      axisId,
      parentTopicId: "t-1-1",
      code: "1.1.1",
      name: "RAM DDR5",
      orderIndex: 3,
    },
    {
      id: "t-1-2",
      axisId,
      parentTopicId: "t-1",
      code: "1.2",
      name: "Armazenamento",
      orderIndex: 4,
    },
    { id: "t-2", axisId, parentTopicId: null, code: "2", name: "Redes Locais", orderIndex: 5 },
  ];

  it("classifica corretamente as faixas do semáforo", () => {
    expect(classifyTrafficLight(100)).toBe("GREEN");
    expect(classifyTrafficLight(70)).toBe("GREEN");
    expect(classifyTrafficLight(69.99)).toBe("YELLOW");
    expect(classifyTrafficLight(50)).toBe("YELLOW");
    expect(classifyTrafficLight(49.99)).toBe("RED");
    expect(classifyTrafficLight(0)).toBe("RED");
  });

  it("propaga acertos/erros de subtópicos para pais sem dupla contagem e gera ranking de dificuldades", () => {
    const answers: DiagnosticAnswerFact[] = [
      {
        questionId: "q-1",
        axisId,
        topicIds: ["t-1-1-1", "t-1-1"],
        isCorrect: false,
      },
      { questionId: "q-2", axisId, topicIds: ["t-1-1-1"], isCorrect: false },
      { questionId: "q-3", axisId, topicIds: ["t-1-2"], isCorrect: true },
      { questionId: "q-4", axisId, topicIds: ["t-1-2"], isCorrect: true },
      { questionId: "q-5", axisId, topicIds: ["t-2"], isCorrect: true },
      { questionId: "q-6", axisId, topicIds: ["t-2"], isCorrect: false },
    ];

    const report = buildDiagnosticsReport(topics, answers);

    expect(report.overallTotal).toBe(6);
    expect(report.overallCorrect).toBe(3);
    expect(report.overallAccuracyPct).toBe(50);
    expect(report.overallTrafficLight).toBe("YELLOW");

    const rootHardware = report.topicTree.find((node) => node.id === "t-1");
    expect(rootHardware?.total).toBe(4);
    expect(rootHardware?.correct).toBe(2);
    expect(rootHardware?.accuracyPct).toBe(50);
    expect(rootHardware?.trafficLight).toBe("YELLOW");

    const nodeMemorias = rootHardware?.children.find((node) => node.id === "t-1-1");
    expect(nodeMemorias?.directTotal).toBe(1);
    expect(nodeMemorias?.total).toBe(2);
    expect(nodeMemorias?.accuracyPct).toBe(0);
    expect(nodeMemorias?.trafficLight).toBe("RED");

    const nodeArmazenamento = rootHardware?.children.find((node) => node.id === "t-1-2");
    expect(nodeArmazenamento?.accuracyPct).toBe(100);
    expect(nodeArmazenamento?.trafficLight).toBe("GREEN");

    expect(report.difficultyRanking[0]?.accuracyPct).toBe(0);
    expect(report.difficultyRanking[report.difficultyRanking.length - 1]?.id).toBe("t-1-2");
  });
});

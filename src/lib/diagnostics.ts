import { roundToTwo } from "@/lib/grading";
import type { TrafficLight } from "@/types/domain";

export interface DiagnosticTopicNode {
  id: string;
  axisId: string;
  parentTopicId: string | null;
  code: string | null;
  name: string;
  orderIndex: number;
}

export interface DiagnosticAnswerFact {
  questionId: string;
  axisId: string;
  topicIds: readonly string[];
  isCorrect: boolean;
}

export interface TopicDiagnosticItem {
  id: string;
  axisId: string;
  parentTopicId: string | null;
  code: string | null;
  name: string;
  orderIndex: number;
  directTotal: number;
  directCorrect: number;
  total: number;
  correct: number;
  accuracyPct: number;
  trafficLight: TrafficLight;
  children: TopicDiagnosticItem[];
}

export interface DiagnosticsReport {
  topicTree: TopicDiagnosticItem[];
  flatTopics: TopicDiagnosticItem[];
  difficultyRanking: TopicDiagnosticItem[];
  overallTotal: number;
  overallCorrect: number;
  overallAccuracyPct: number;
  overallTrafficLight: TrafficLight;
}

/**
 * Classifica o aproveitamento percentual no semáforo pedagógico:
 * Verde >= 70%, Amarelo 50%–69%, Vermelho < 50%.
 */
export function classifyTrafficLight(accuracyPct: number): TrafficLight {
  if (accuracyPct >= 70) {
    return "GREEN";
  }
  if (accuracyPct >= 50) {
    return "YELLOW";
  }
  return "RED";
}

function computeAccuracy(correct: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return roundToTwo((correct / total) * 100);
}

function compareTopics(
  a: Pick<DiagnosticTopicNode, "orderIndex" | "code" | "name">,
  b: Pick<DiagnosticTopicNode, "orderIndex" | "code" | "name">,
): number {
  if (a.orderIndex !== b.orderIndex) {
    return a.orderIndex - b.orderIndex;
  }
  const codeCompare = (a.code ?? "").localeCompare(b.code ?? "", "pt-BR", { numeric: true });
  if (codeCompare !== 0) {
    return codeCompare;
  }
  return a.name.localeCompare(b.name, "pt-BR");
}

/**
 * Agrega acertos/erros por tópico e subtópico (com propagação hierárquica sem dupla contagem),
 * retornando árvore, ranking de dificuldades e totais gerais.
 */
export function buildDiagnosticsReport(
  topics: readonly DiagnosticTopicNode[],
  answers: readonly DiagnosticAnswerFact[],
): DiagnosticsReport {
  const topicById = new Map<string, DiagnosticTopicNode>();
  for (const topic of topics) {
    topicById.set(topic.id, topic);
  }

  const directStats = new Map<string, { total: number; correct: number }>();
  const propagatedStats = new Map<string, { total: number; correct: number }>();

  for (const topic of topics) {
    directStats.set(topic.id, { total: 0, correct: 0 });
    propagatedStats.set(topic.id, { total: 0, correct: 0 });
  }

  let overallTotal = 0;
  let overallCorrect = 0;

  for (const answer of answers) {
    overallTotal += 1;
    if (answer.isCorrect) {
      overallCorrect += 1;
    }

    const directSeen = new Set<string>();
    const ancestorSeen = new Set<string>();

    for (const rawTopicId of answer.topicIds) {
      if (!topicById.has(rawTopicId) || directSeen.has(rawTopicId)) {
        continue;
      }
      directSeen.add(rawTopicId);

      const directEntry = directStats.get(rawTopicId);
      if (directEntry) {
        directEntry.total += 1;
        if (answer.isCorrect) {
          directEntry.correct += 1;
        }
      }

      // Propaga do tópico atual até os ancestrais com proteção contra ciclos e dupla contagem
      let currentId: string | null = rawTopicId;
      while (currentId !== null && !ancestorSeen.has(currentId)) {
        const node = topicById.get(currentId);
        if (!node) {
          break;
        }
        ancestorSeen.add(currentId);

        const propEntry = propagatedStats.get(currentId);
        if (propEntry) {
          propEntry.total += 1;
          if (answer.isCorrect) {
            propEntry.correct += 1;
          }
        }

        currentId = node.parentTopicId;
      }
    }
  }

  const itemById = new Map<string, TopicDiagnosticItem>();
  for (const topic of topics) {
    const direct = directStats.get(topic.id) ?? { total: 0, correct: 0 };
    const propagated = propagatedStats.get(topic.id) ?? { total: 0, correct: 0 };
    const accuracyPct = computeAccuracy(propagated.correct, propagated.total);

    itemById.set(topic.id, {
      id: topic.id,
      axisId: topic.axisId,
      parentTopicId: topic.parentTopicId,
      code: topic.code,
      name: topic.name,
      orderIndex: topic.orderIndex,
      directTotal: direct.total,
      directCorrect: direct.correct,
      total: propagated.total,
      correct: propagated.correct,
      accuracyPct,
      trafficLight: classifyTrafficLight(accuracyPct),
      children: [],
    });
  }

  const roots: TopicDiagnosticItem[] = [];
  for (const item of itemById.values()) {
    if (item.parentTopicId && item.parentTopicId !== item.id && itemById.has(item.parentTopicId)) {
      itemById.get(item.parentTopicId)!.children.push(item);
    } else {
      roots.push(item);
    }
  }

  const sortTree = (nodes: TopicDiagnosticItem[]): void => {
    nodes.sort(compareTopics);
    for (const node of nodes) {
      if (node.children.length > 0) {
        sortTree(node.children);
      }
    }
  };
  sortTree(roots);

  const flatTopics: TopicDiagnosticItem[] = [];
  const collectFlat = (nodes: readonly TopicDiagnosticItem[]): void => {
    for (const node of nodes) {
      flatTopics.push(node);
      if (node.children.length > 0) {
        collectFlat(node.children);
      }
    }
  };
  collectFlat(roots);

  const difficultyRanking = flatTopics
    .filter((item) => item.total > 0)
    .slice()
    .sort((a, b) => {
      if (a.accuracyPct !== b.accuracyPct) {
        return a.accuracyPct - b.accuracyPct;
      }
      if (b.total !== a.total) {
        return b.total - a.total;
      }
      return compareTopics(a, b);
    });

  const overallAccuracyPct = computeAccuracy(overallCorrect, overallTotal);

  return {
    topicTree: roots,
    flatTopics,
    difficultyRanking,
    overallTotal,
    overallCorrect,
    overallAccuracyPct,
    overallTrafficLight: classifyTrafficLight(overallAccuracyPct),
  };
}

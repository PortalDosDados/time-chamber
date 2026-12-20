import type { AdminQuestionDto } from "@/types/domain";

const OPTION_LETTERS = ["A", "B", "C", "D", "E"] as const;

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Serializa questões para JSON no mesmo formato aceito por `parseQuestionsJson`.
 */
export function serializeQuestionsJson(
  questions: AdminQuestionDto[],
  topicCodeById: Map<string, string>,
): string {
  const payload = questions.map((q) => {
    const topicCodes = q.topicIds
      .map((id) => topicCodeById.get(id)?.trim())
      .filter((code): code is string => Boolean(code));

    return {
      type: q.type,
      promptMarkdown: q.promptMarkdown,
      imageUrl: q.imageUrl,
      explanationMarkdown: q.explanationMarkdown,
      topicCodes: topicCodes.length > 0 ? topicCodes : undefined,
      topicIds: q.topicIds,
      options: q.options.map((opt, idx) => ({
        text: opt.text,
        isCorrect: opt.isCorrect,
        orderIndex: opt.orderIndex ?? idx + 1,
      })),
    };
  });

  return JSON.stringify(payload, null, 2);
}

/**
 * Serializa questões para CSV no mesmo formato aceito por `parseQuestionsCsv`.
 */
export function serializeQuestionsCsv(
  questions: AdminQuestionDto[],
  topicCodeById: Map<string, string>,
): string {
  const headers = [
    "Tipo",
    "Enunciado",
    "Alternativa A",
    "Alternativa B",
    "Alternativa C",
    "Alternativa D",
    "Alternativa E",
    "Correta",
    "Explicacao",
    "Assuntos",
    "Imagem",
  ];

  const rows = questions.map((q) => {
    const sortedOptions = [...q.options].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
    const optionCells = OPTION_LETTERS.map((_, idx) => sortedOptions[idx]?.text ?? "");
    const correctIndex = sortedOptions.findIndex((opt) => opt.isCorrect);
    const correctLetter = correctIndex >= 0 ? (OPTION_LETTERS[correctIndex] ?? "A") : "A";
    const topicCodes = q.topicIds
      .map((id) => topicCodeById.get(id)?.trim())
      .filter((code): code is string => Boolean(code))
      .join(";");

    return [
      q.type,
      q.promptMarkdown,
      ...optionCells,
      correctLetter,
      q.explanationMarkdown ?? "",
      topicCodes,
      q.imageUrl ?? "",
    ].map((cell) => escapeCsvCell(cell));
  });

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
}

export function triggerTextDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

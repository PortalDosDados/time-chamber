import { z } from "zod";
import type { QuestionType } from "@/types/domain";

export interface ImportedQuestionOption {
  text: string;
  isCorrect: boolean;
  orderIndex: number;
}

export interface ImportedQuestion {
  type: QuestionType;
  promptMarkdown: string;
  imageUrl: string | null;
  explanationMarkdown: string | null;
  topicCodes: string[];
  topicIds: string[];
  options: ImportedQuestionOption[];
}

export interface QuestionImportIssue {
  index: number;
  message: string;
}

export interface QuestionImportResult {
  questions: ImportedQuestion[];
  issues: QuestionImportIssue[];
}

const importedQuestionOptionSchema = z.object({
  text: z.string().trim().min(1, "Texto da alternativa não pode ser vazio."),
  isCorrect: z.boolean(),
  orderIndex: z.number().int().positive().optional(),
});

export const importedQuestionSchema = z
  .object({
    type: z.enum(["MULTIPLE_CHOICE", "TRUE_FALSE"]),
    promptMarkdown: z.string().trim().min(1, "Enunciado da questão é obrigatório."),
    imageUrl: z
      .string()
      .trim()
      .url("URL da imagem inválida.")
      .refine(
        (url) => {
          try {
            const parsed = new URL(url);
            return parsed.protocol === "http:" || parsed.protocol === "https:";
          } catch {
            return false;
          }
        },
        { message: "URL da imagem deve usar protocolo http:// ou https://." },
      )
      .nullable()
      .optional(),
    explanationMarkdown: z.string().trim().nullable().optional(),
    topicCodes: z.array(z.string().trim().min(1)).optional(),
    topicIds: z.array(z.string().uuid()).optional(),
    options: z
      .array(importedQuestionOptionSchema)
      .min(2, "Cada questão precisa de pelo menos 2 alternativas."),
  })
  .superRefine((value, ctx) => {
    const correctCount = value.options.filter((opt) => opt.isCorrect).length;
    if (correctCount !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cada questão deve possuir exatamente 1 alternativa correta.",
        path: ["options"],
      });
    }
  });

function normalizeQuestionPayload(raw: z.infer<typeof importedQuestionSchema>): ImportedQuestion {
  return {
    type: raw.type,
    promptMarkdown: raw.promptMarkdown,
    imageUrl: raw.imageUrl ?? null,
    explanationMarkdown: raw.explanationMarkdown ?? null,
    topicCodes: raw.topicCodes ?? [],
    topicIds: raw.topicIds ?? [],
    options: raw.options.map((opt, idx) => ({
      text: opt.text,
      isCorrect: opt.isCorrect,
      orderIndex: opt.orderIndex ?? idx + 1,
    })),
  };
}

/**
 * Valida e importa um lote de questões em JSON.
 */
export function parseQuestionsJson(jsonText: string): QuestionImportResult {
  let decoded: unknown;
  try {
    decoded = JSON.parse(jsonText);
  } catch {
    throw new Error("JSON inválido: verifique a sintaxe do arquivo.");
  }

  if (!Array.isArray(decoded)) {
    throw new Error("O arquivo JSON deve conter um array de questões.");
  }

  const questions: ImportedQuestion[] = [];
  const issues: QuestionImportIssue[] = [];

  decoded.forEach((entry, idx) => {
    const parsed = importedQuestionSchema.safeParse(entry);
    if (!parsed.success) {
      issues.push({
        index: idx + 1,
        message: parsed.error.issues.map((issue) => issue.message).join(" "),
      });
      return;
    }
    questions.push(normalizeQuestionPayload(parsed.data));
  });

  return { questions, issues };
}

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parseQuestionType(rawType: string): QuestionType {
  const normalized = normalizeHeader(rawType);
  if (
    normalized === "true_false" ||
    normalized === "vf" ||
    normalized === "v/f" ||
    normalized === "verdadeiro/falso"
  ) {
    return "TRUE_FALSE";
  }
  return "MULTIPLE_CHOICE";
}

function detectCsvDelimiter(text: string): "," | ";" {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === "\n" || ch === "\r")) {
      break;
    }
    if (!inQuotes) {
      if (ch === ",") commas += 1;
      if (ch === ";") semicolons += 1;
    }
  }

  return semicolons > commas ? ";" : ",";
}

function parseCsvMatrix(rawCsv: string): string[][] {
  const text = rawCsv.replace(/^\uFEFF/, "");
  if (!text.trim()) return [];

  const delimiter = detectCsvDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(field);
      if (row.some((cell) => cell.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim().length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

/**
 * Importa questões em lote a partir de CSV com colunas:
 * `Tipo`, `Enunciado`, `Alternativa A`..`Alternativa E` (ou `A`..`E`), `Correta`, `Explicacao`, `Assuntos`, `Imagem`.
 */
export function parseQuestionsCsv(csvText: string): QuestionImportResult {
  const matrix = parseCsvMatrix(csvText);

  if (matrix.length <= 1) {
    return { questions: [], issues: [] };
  }

  const headerIndex = new Map<string, number>();
  (matrix[0] ?? []).forEach((cell, idx) => {
    headerIndex.set(normalizeHeader(cell), idx);
  });

  const getCell = (row: string[], ...aliases: string[]): string => {
    for (const alias of aliases) {
      const idx = headerIndex.get(normalizeHeader(alias));
      if (idx !== undefined) {
        return (row[idx] ?? "").trim();
      }
    }
    return "";
  };

  const questions: ImportedQuestion[] = [];
  const issues: QuestionImportIssue[] = [];
  const optionLetters = ["A", "B", "C", "D", "E"] as const;

  for (let rowIdx = 1; rowIdx < matrix.length; rowIdx += 1) {
    const row = matrix[rowIdx] ?? [];
    const promptMarkdown = getCell(row, "Enunciado", "Pergunta", "promptMarkdown");
    const rawType = getCell(row, "Tipo", "type");
    const correctMarker = getCell(row, "Correta", "Gabarito", "correct").toUpperCase();
    const explanation = getCell(row, "Explicacao", "Explicação", "explanationMarkdown");
    const imageUrl = getCell(row, "Imagem", "imageUrl");
    const rawTopics = getCell(row, "Assuntos", "Topicos", "Tópicos", "topicCodes");

    if (!promptMarkdown && !correctMarker) {
      continue;
    }

    const type = parseQuestionType(rawType);
    const options: ImportedQuestionOption[] = [];

    if (type === "TRUE_FALSE" && !getCell(row, "Alternativa A", "A")) {
      options.push(
        {
          text: "Verdadeiro",
          isCorrect:
            correctMarker === "V" || correctMarker === "A" || correctMarker === "VERDADEIRO",
          orderIndex: 1,
        },
        {
          text: "Falso",
          isCorrect: correctMarker === "F" || correctMarker === "B" || correctMarker === "FALSO",
          orderIndex: 2,
        },
      );
    } else {
      optionLetters.forEach((letter) => {
        const text = getCell(row, `Alternativa ${letter}`, letter);
        if (text) {
          let isCorrect = correctMarker === letter;
          if (type === "TRUE_FALSE") {
            const normalizedText = normalizeHeader(text);
            if (correctMarker === "V" || correctMarker === "VERDADEIRO") {
              isCorrect =
                normalizedText === "verdadeiro" || (letter === "A" && normalizedText !== "falso");
            } else if (correctMarker === "F" || correctMarker === "FALSO") {
              isCorrect =
                normalizedText === "falso" || (letter === "B" && normalizedText !== "verdadeiro");
            }
          }
          options.push({
            text,
            isCorrect,
            orderIndex: options.length + 1,
          });
        }
      });
    }

    const candidate = {
      type,
      promptMarkdown,
      imageUrl: imageUrl || null,
      explanationMarkdown: explanation || null,
      topicCodes: rawTopics
        ? rawTopics
            .split(";")
            .map((part) => part.trim())
            .filter((part) => part.length > 0)
        : [],
      options,
    };

    const parsed = importedQuestionSchema.safeParse(candidate);
    if (!parsed.success) {
      issues.push({
        index: rowIdx + 1,
        message: parsed.error.issues.map((issue) => issue.message).join(" "),
      });
      continue;
    }

    questions.push(normalizeQuestionPayload(parsed.data));
  }

  return { questions, issues };
}

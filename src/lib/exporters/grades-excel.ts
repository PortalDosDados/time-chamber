import writeXlsxFile, { type Row, type SheetOptions } from "write-excel-file/browser";
import { DEFAULT_PASSING_GRADE, roundToTwo } from "@/lib/grading";

type ColumnConfig = NonNullable<SheetOptions<unknown>["columns"]>[number];

export interface GradeExportActivity {
  id: string;
  title: string;
}

export interface GradeExportStudentRow {
  username: string;
  displayName: string;
  grades: Record<string, number | null | undefined>;
  average: number | null;
  isPassing: boolean | null;
}

export interface GradeExportInput {
  axisName: string;
  passingGrade?: number;
  activities: readonly GradeExportActivity[];
  students: readonly GradeExportStudentRow[];
}

function formatGradeCell(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  return roundToTwo(value).toFixed(2).replace(".", ",");
}

function resolveStatusLabel(
  average: number | null,
  isPassing: boolean | null,
  passingGrade: number,
): string {
  if (average === null) {
    return "Sem nota";
  }
  const approved = isPassing ?? average >= passingGrade;
  return approved ? "Aprovado" : "Abaixo da média";
}

function escapeCsvField(value: string): string {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Monta a matriz tabular do boletim do Eixo de Conhecimento para exportação `.xlsx` ou `.csv`.
 */
export function buildGradesMatrixRows(input: GradeExportInput): string[][] {
  const passingGrade = input.passingGrade ?? DEFAULT_PASSING_GRADE;
  const header = [
    "Eixo de Conhecimento",
    "Usuário",
    "Aluno",
    ...input.activities.map((activity) => activity.title),
    "Média Aritmética",
    `Situação (>= ${passingGrade.toFixed(1).replace(".", ",")})`,
  ];

  const body = input.students.map((student) => [
    input.axisName,
    student.username,
    student.displayName,
    ...input.activities.map((activity) => formatGradeCell(student.grades[activity.id])),
    formatGradeCell(student.average),
    resolveStatusLabel(student.average, student.isPassing, passingGrade),
  ]);

  return [header, ...body];
}

/**
 * Monta os dados estruturados da planilha `.xlsx` do boletim do Eixo de Conhecimento.
 */
export function buildGradesSheetData(input: GradeExportInput): {
  rows: Row[];
  columns: ColumnConfig[];
} {
  const matrix = buildGradesMatrixRows(input);
  const rows: Row[] = matrix.map((row, rowIdx) =>
    row.map((value) => (rowIdx === 0 ? { value, fontWeight: "bold" as const } : { value })),
  );

  const columns: ColumnConfig[] = [
    { width: 28 },
    { width: 18 },
    { width: 26 },
    ...input.activities.map(() => ({ width: 18 })),
    { width: 18 },
    { width: 20 },
  ];

  return { rows, columns };
}

/**
 * Gera string CSV UTF-8 com BOM e separador `;` (compatível com Excel PT-BR).
 */
export function buildGradesCsv(input: GradeExportInput): string {
  const rows = buildGradesMatrixRows(input);
  const csvLines = rows.map((row) => row.map((cell) => escapeCsvField(cell)).join(";"));
  return `\uFEFF${csvLines.join("\r\n")}`;
}

/**
 * Faz o download do boletim em formato `.xlsx` no navegador.
 */
export async function exportGradesXlsx(
  input: GradeExportInput,
  filename = "boletim-sala-do-templo.xlsx",
): Promise<void> {
  const { rows, columns } = buildGradesSheetData(input);
  await writeXlsxFile(rows, {
    sheet: "Boletim",
    columns,
  }).toFile(filename);
}

/**
 * Faz o download do boletim em formato `.csv` no navegador.
 */
export function exportGradesCsv(
  input: GradeExportInput,
  filename = "boletim-sala-do-templo.csv",
): void {
  const csv = buildGradesCsv(input);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

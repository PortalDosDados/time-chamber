import type { StudentPinResetResult } from "@/types/domain";

export interface BatchStudentDraft {
  displayName: string;
  username: string;
  pin: string | null;
  autoUsername: boolean;
}

export interface BatchStudentParseResult {
  items: BatchStudentDraft[];
  issues: string[];
}

export const MAX_STUDENTS_BATCH = 200;

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const HEADER_NAMES = new Set(["nome", "aluno", "estudante", "displayname", "display_name", "name"]);

export function slugifyUsername(displayName: string): string {
  const cleaned = displayName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s._-]+/g, " ")
    .trim()
    .replace(/\s+/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "")
    .replace(/\.{2,}/g, ".");

  let candidate = cleaned.slice(0, 32).replace(/^[._-]+|[._-]+$/g, "");
  if (candidate.length === 0 || !/^[a-z0-9]/.test(candidate)) {
    candidate = `aluno.${candidate.replace(/^[^a-z0-9]+/, "")}`;
  }
  if (candidate.length < 3) {
    candidate = candidate.padEnd(3, "1");
  }
  return candidate.slice(0, 32);
}

function splitRowColumns(line: string): string[] {
  const sep = line.includes(";") ? ";" : line.includes(",") ? "," : null;
  if (!sep) return [line.trim()];

  return line.split(sep).map((cell) =>
    cell
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim(),
  );
}

export function parseStudentsBatchInput(rawText: string): BatchStudentParseResult {
  const lines = rawText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const items: BatchStudentDraft[] = [];
  const issues: string[] = [];
  const seenUsernames = new Set<string>();

  lines.forEach((line, idx) => {
    const cols = splitRowColumns(line);
    const firstLower = (cols[0] ?? "").toLowerCase();
    if (idx === 0 && HEADER_NAMES.has(firstLower)) {
      return;
    }

    const displayName = (cols[0] ?? "").trim();
    if (displayName.length < 2) {
      issues.push(`Linha ${idx + 1}: nome muito curto ("${displayName}").`);
      return;
    }

    const explicitUsername = (cols[1] ?? "").trim().toLowerCase();
    const autoUsername = explicitUsername.length === 0;
    let username = autoUsername ? slugifyUsername(displayName) : explicitUsername;

    if (!USERNAME_REGEX.test(username)) {
      issues.push(`Linha ${idx + 1}: usuário "@${username}" inválido.`);
      return;
    }

    if (seenUsernames.has(username)) {
      if (!autoUsername) {
        issues.push(`Linha ${idx + 1}: usuário "@${username}" duplicado na lista.`);
        return;
      }
      let suffix = 2;
      while (suffix <= 999) {
        const candidate = `${username.slice(0, 32 - String(suffix).length)}${suffix}`;
        if (!seenUsernames.has(candidate)) {
          username = candidate;
          break;
        }
        suffix += 1;
      }
    }
    seenUsernames.add(username);

    const rawPin = (cols[2] ?? "").trim();
    if (rawPin.length > 0 && rawPin.length < 4) {
      issues.push(`Linha ${idx + 1}: PIN de "${displayName}" deve ter pelo menos 4 caracteres.`);
      return;
    }

    items.push({
      displayName,
      username,
      pin: rawPin.length > 0 ? rawPin : null,
      autoUsername,
    });
  });

  if (items.length > MAX_STUDENTS_BATCH) {
    issues.push(
      `O lote possui ${items.length} estudantes válidos, acima do limite máximo de ${MAX_STUDENTS_BATCH} por envio.`,
    );
  }

  return { items, issues };
}

function escapeCsvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildStudentCredentialsCsv(items: readonly StudentPinResetResult[]): string {
  const header = ["Nome", "Usuário", "PIN"];
  const rows = items.map((item) => [item.displayName, `@${item.username}`, item.tempPin]);
  const lines = [header, ...rows].map((row) => row.map(escapeCsvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}`;
}

export function exportStudentCredentialsCsv(
  items: readonly StudentPinResetResult[],
  filename = "credenciais-estudantes.csv",
): void {
  const csv = buildStudentCredentialsCsv(items);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function formatStudentCredentialsText(items: readonly StudentPinResetResult[]): string {
  return items
    .map((item) => `${item.displayName} | @${item.username} | PIN: ${item.tempPin}`)
    .join("\n");
}

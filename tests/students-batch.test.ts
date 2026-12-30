import { describe, expect, it } from "vitest";
import {
  buildStudentCredentialsCsv,
  formatStudentCredentialsText,
  MAX_STUDENTS_BATCH,
  parseStudentsBatchInput,
  slugifyUsername,
} from "@/lib/importers/students-batch";

describe("Cadastro de estudantes em lote", () => {
  it("gera username válido em minúsculas removendo acentos e espaços", () => {
    expect(slugifyUsername("João Pedro Álvares")).toBe("joao.pedro.alvares");
    expect(slugifyUsername("Ana")).toBe("ana");
    expect(slugifyUsername("Zé")).toBe("ze1");
  });

  it("interpreta lista simples e CSV com deduplicação local automática", () => {
    const raw = [
      "Nome;Usuario;PIN",
      "Ana Clara",
      "Ana Clara",
      "Bruno Lima;bruno.custom;9876",
      "Carla Souza, carla.s, 4567",
      "X",
    ].join("\n");

    const result = parseStudentsBatchInput(raw);
    expect(result.issues).toHaveLength(1);
    expect(result.items).toEqual([
      { displayName: "Ana Clara", username: "ana.clara", pin: null, autoUsername: true },
      { displayName: "Ana Clara", username: "ana.clara2", pin: null, autoUsername: true },
      { displayName: "Bruno Lima", username: "bruno.custom", pin: "9876", autoUsername: false },
      { displayName: "Carla Souza", username: "carla.s", pin: "4567", autoUsername: false },
    ]);
  });

  it("gera CSV com BOM e texto formatado de credenciais", () => {
    const created = [
      { id: "1", username: "ana.clara", displayName: "Ana Clara", tempPin: "482910" },
    ];
    const csv = buildStudentCredentialsCsv(created);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Nome;Usuário;PIN");
    expect(csv).toContain("Ana Clara;@ana.clara;482910");

    expect(formatStudentCredentialsText(created)).toBe("Ana Clara | @ana.clara | PIN: 482910");
  });

  it("valida o limite máximo de 200 estudantes por lote (MAX_STUDENTS_BATCH)", () => {
    expect(MAX_STUDENTS_BATCH).toBe(200);

    const exactLines = Array.from(
      { length: MAX_STUDENTS_BATCH },
      (_, idx) => `Estudante ${idx + 1}`,
    ).join("\n");
    const exactResult = parseStudentsBatchInput(exactLines);
    expect(exactResult.items).toHaveLength(200);
    expect(exactResult.issues).toHaveLength(0);

    const overLines = Array.from(
      { length: MAX_STUDENTS_BATCH + 1 },
      (_, idx) => `Estudante ${idx + 1}`,
    ).join("\n");
    const overResult = parseStudentsBatchInput(overLines);
    expect(overResult.items).toHaveLength(201);
    expect(overResult.issues).toHaveLength(1);
    expect(overResult.issues[0]).toContain("200");
  });
});

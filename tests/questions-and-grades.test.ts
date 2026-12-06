import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { buildGradesCsv, buildGradesWorkbook } from "@/lib/exporters/grades-excel";
import { parseQuestionsCsv, parseQuestionsJson } from "@/lib/importers/questions";

describe("Importador de questões e exportador de boletim", () => {
  it("importa questões JSON válidas e registra erro quando não há exatamente 1 alternativa correta", () => {
    const json = JSON.stringify([
      {
        type: "MULTIPLE_CHOICE",
        promptMarkdown: "Qual protocolo opera na camada de transporte com entrega confiável?",
        topicCodes: ["1.1", "1.2"],
        options: [
          { text: "UDP", isCorrect: false },
          { text: "TCP", isCorrect: true },
          { text: "ICMP", isCorrect: false },
        ],
      },
      {
        type: "TRUE_FALSE",
        promptMarkdown: "Questão inválida com duas corretas",
        options: [
          { text: "Verdadeiro", isCorrect: true },
          { text: "Falso", isCorrect: true },
        ],
      },
    ]);

    const result = parseQuestionsJson(json);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]?.topicCodes).toEqual(["1.1", "1.2"]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.index).toBe(2);
  });

  it("importa questões CSV de múltipla escolha e verdadeiro/falso", () => {
    const csv = [
      "Tipo,Enunciado,Alternativa A,Alternativa B,Alternativa C,Correta,Explicacao,Topicos",
      'MULTIPLE_CHOICE,"Qual porta padrão do HTTPS?",80,443,22,B,"HTTPS usa TLS na porta 443","1.1; 1.2"',
      'TRUE_FALSE,"IPv6 possui endereços de 128 bits.",,,,V,"Sim, 128 bits","2.1"',
    ].join("\n");

    const result = parseQuestionsCsv(csv);
    expect(result.issues).toHaveLength(0);
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]?.options.find((o) => o.isCorrect)?.text).toBe("443");
    expect(result.questions[1]?.options.find((o) => o.isCorrect)?.text).toBe("Verdadeiro");
  });

  it("gera boletim em .xlsx e .csv por Eixo de Conhecimento com média aritmética e corte 7,0", () => {
    const input = {
      axisName: "Lógica de Programação",
      passingGrade: 7.0,
      activities: [
        { id: "act-1", title: "Prova 1" },
        { id: "act-2", title: "Prova 2" },
      ],
      students: [
        {
          username: "ana.clara",
          displayName: "Ana Clara",
          grades: { "act-1": 8.0, "act-2": 6.5 },
          average: 7.25,
          isPassing: true,
        },
        {
          username: "bruno.lima",
          displayName: "Bruno Lima",
          grades: { "act-1": 5.0, "act-2": 6.0 },
          average: 5.5,
          isPassing: false,
        },
      ],
    };

    const wb = buildGradesWorkbook(input);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });

    expect(rows[0]).toEqual([
      "Eixo de Conhecimento",
      "Usuário",
      "Aluno",
      "Prova 1",
      "Prova 2",
      "Média Aritmética",
      "Situação (>= 7,0)",
    ]);
    expect(rows[1]).toContain("Aprovado");
    expect(rows[2]).toContain("Abaixo da média");

    const csv = buildGradesCsv(input);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Lógica de Programação;ana.clara;Ana Clara;8,00;6,50;7,25;Aprovado");
  });
});

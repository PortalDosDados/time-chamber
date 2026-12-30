import { describe, expect, it } from "vitest";
import { buildGradesCsv, buildGradesSheetData } from "@/lib/exporters/grades-excel";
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

    const { rows, columns } = buildGradesSheetData(input);
    const cellValue = (cell: unknown): string => {
      if (cell && typeof cell === "object" && "value" in cell) {
        return String((cell as { value: unknown }).value ?? "");
      }
      return String(cell ?? "");
    };

    expect(columns).toHaveLength(7);
    expect(rows[0].map(cellValue)).toEqual([
      "Eixo de Conhecimento",
      "Usuário",
      "Aluno",
      "Prova 1",
      "Prova 2",
      "Média Aritmética",
      "Situação (>= 7,0)",
    ]);
    expect(rows[1].map(cellValue)).toContain("Aprovado");
    expect(rows[2].map(cellValue)).toContain("Abaixo da média");

    const csv = buildGradesCsv(input);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Lógica de Programação;ana.clara;Ana Clara;8,00;6,50;7,25;Aprovado");
  });

  it("aceita V/F em TRUE_FALSE com colunas A/B preenchidas e bloqueia URLs não-http(s) em imageUrl", () => {
    const csv = [
      "Tipo,Enunciado,Alternativa A,Alternativa B,Correta,Imagem",
      'TRUE_FALSE,"TCP garante entrega ordenada.",Verdadeiro,Falso,V,https://cdn.example.com/tcp.png',
      'TRUE_FALSE,"UDP realiza handshake de três vias.",Verdadeiro,Falso,F,http://cdn.example.com/udp.png',
      'TRUE_FALSE,"URL maliciosa.",Verdadeiro,Falso,V,javascript:alert(1)',
      'TRUE_FALSE,"URL ftp.",Verdadeiro,Falso,F,ftp://example.com/img.png',
    ].join("\n");

    const csvResult = parseQuestionsCsv(csv);
    expect(csvResult.questions).toHaveLength(2);
    expect(csvResult.questions[0]?.options.find((o) => o.isCorrect)?.text).toBe("Verdadeiro");
    expect(csvResult.questions[1]?.options.find((o) => o.isCorrect)?.text).toBe("Falso");
    expect(csvResult.issues).toHaveLength(2);
    expect(csvResult.issues.map((issue) => issue.index)).toEqual([4, 5]);

    const jsonResult = parseQuestionsJson(
      JSON.stringify([
        {
          type: "TRUE_FALSE",
          promptMarkdown: "Imagem com protocolo proibido",
          imageUrl: "javascript:alert(1)",
          options: [
            { text: "Verdadeiro", isCorrect: true },
            { text: "Falso", isCorrect: false },
          ],
        },
        {
          type: "TRUE_FALSE",
          promptMarkdown: "Imagem ftp proibida",
          imageUrl: "ftp://example.com/img.png",
          options: [
            { text: "Verdadeiro", isCorrect: true },
            { text: "Falso", isCorrect: false },
          ],
        },
      ]),
    );
    expect(jsonResult.questions).toHaveLength(0);
    expect(jsonResult.issues).toHaveLength(2);
  });
});

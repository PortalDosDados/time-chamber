import { BarChart2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Banner } from "@/components/Banner";
import { DiagnosticsView } from "@/components/DiagnosticsView";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { buildDiagnosticsReport } from "@/lib/diagnostics";
import { rpcCall } from "@/lib/supabase";
import type { StudentDiagnosticsResponse } from "@/types/domain";

export function StudentDiagnosticsPage() {
  const [data, setData] = useState<StudentDiagnosticsResponse | null>(null);
  const [selectedAxisId, setSelectedAxisId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    rpcCall<StudentDiagnosticsResponse>("student_get_diagnostics", {
      p_axis_id: selectedAxisId || null,
    })
      .then(setData)
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Erro ao carregar diagnóstico.");
      })
      .finally(() => setLoading(false));
  }, [selectedAxisId]);

  const report = useMemo(() => {
    if (!data) return null;
    return buildDiagnosticsReport(data.topics, data.answers);
  }, [data]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Meu Desempenho</h1>
          <p className="text-sm text-slate-600">
            Acompanhe seus pontos fortes e os tópicos que precisam de mais revisão.
          </p>
        </div>

        {data && data.axes.length > 0 ? (
          <select
            value={selectedAxisId}
            onChange={(e) => setSelectedAxisId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Todos os eixos inscritos</option>
            {data.axes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code ? `${a.code} — ` : ""}
                {a.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {error ? <Banner variant="error" message={error} /> : null}

      {loading ? (
        <LoadingState message="Analisando seu histórico de respostas..." />
      ) : !report || data?.axes.length === 0 ? (
        <EmptyState
          icon={BarChart2}
          title="Sem dados de desempenho ainda"
          description="Inscreva-se em um Eixo de Conhecimento e responda às atividades para gerar o diagnóstico."
        />
      ) : (
        <DiagnosticsView report={report} />
      )}
    </div>
  );
}

import { BarChart2, PlayCircle, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { DiagnosticsView } from "@/components/DiagnosticsView";
import { EmptyState, LoadingState } from "@/components/LoadingState";
import { buildDiagnosticsReport } from "@/lib/diagnostics";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type { StudentDiagnosticsResponse } from "@/types/domain";

export function StudentDiagnosticsPage() {
  const [data, setData] = useState<StudentDiagnosticsResponse | null>(null);
  const [selectedAxisId, setSelectedAxisId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    rpcCall<StudentDiagnosticsResponse>("student_get_diagnostics", {
      p_axis_id: selectedAxisId || null,
    })
      .then(setData)
      .catch((err) => {
        setError(formatRpcErrorMessage(err, "Erro ao carregar diagnóstico."));
      })
      .finally(() => setLoading(false));
  }, [selectedAxisId]);

  const report = useMemo(() => {
    if (!data) return null;
    return buildDiagnosticsReport(data.topics, data.answers);
  }, [data]);

  const weakTopics = useMemo(() => {
    if (!report) return [];
    return report.difficultyRanking.filter((t) => t.trafficLight !== "GREEN");
  }, [report]);

  const reviewTargetAxisId = useMemo(() => {
    if (weakTopics.length === 0) return null;
    if (selectedAxisId) return selectedAxisId;
    return weakTopics[0]?.axisId ?? null;
  }, [selectedAxisId, weakTopics]);

  const reviewTargetAxisName = useMemo(() => {
    if (!reviewTargetAxisId || !data) return null;
    return data.axes.find((a) => a.id === reviewTargetAxisId)?.name ?? null;
  }, [data, reviewTargetAxisId]);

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
            aria-label="Filtrar diagnóstico por eixo"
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
        <div className="space-y-6">
          {reviewTargetAxisId ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="space-y-0.5">
                <p className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-950">
                  <Sparkles className="h-4 w-4 text-amber-700" aria-hidden="true" />
                  {weakTopics.length} tópico(s) abaixo de 70% identificado(s)
                </p>
                <p className="text-xs text-amber-900">
                  {reviewTargetAxisName
                    ? `Pratique os pontos críticos de ${reviewTargetAxisName} sem afetar suas notas oficiais.`
                    : "Pratique seus pontos críticos sem afetar suas notas oficiais."}
                </p>
              </div>
              <Link
                to={`/aluno/eixos/${reviewTargetAxisId}/revisao?limit=5`}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <PlayCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Iniciar Revisão Guiada
              </Link>
            </div>
          ) : null}
          <DiagnosticsView report={report} />
        </div>
      )}
    </div>
  );
}

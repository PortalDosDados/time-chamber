import { AlertTriangle, Layers } from "lucide-react";
import type { DiagnosticsReport, TopicDiagnosticItem } from "@/lib/diagnostics";
import type { TrafficLight } from "@/types/domain";

const LIGHT_META: Record<TrafficLight, { badge: string; bar: string; label: string }> = {
  GREEN: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    bar: "bg-emerald-500",
    label: "Bom (>= 70%)",
  },
  YELLOW: {
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    bar: "bg-amber-500",
    label: "Atenção (50%–69%)",
  },
  RED: {
    badge: "bg-rose-100 text-rose-800 border-rose-200",
    bar: "bg-rose-500",
    label: "Crítico (< 50%)",
  },
};

function TopicTreeBranch({ item, depth = 0 }: { item: TopicDiagnosticItem; depth?: number }) {
  const style = LIGHT_META[item.trafficLight];
  const hasData = item.total > 0;

  return (
    <div className={depth > 0 ? "mt-2 border-l-2 border-slate-200 pl-3 sm:pl-4" : ""}>
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900">
              {item.code ? (
                <span className="mr-1.5 font-mono text-xs text-slate-500">{item.code}</span>
              ) : null}
              {item.name}
            </p>
            <p className="text-xs text-slate-500">
              {hasData
                ? `${item.correct} acerto(s) em ${item.total} resposta(s)`
                : "Sem respostas registradas ainda"}
            </p>
          </div>
          {hasData ? (
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}
            >
              {item.accuracyPct.toFixed(0)}%
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500">
              —
            </span>
          )}
        </div>
        {hasData ? (
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${style.bar}`}
              style={{ width: `${Math.min(Math.max(item.accuracyPct, 0), 100)}%` }}
            />
          </div>
        ) : null}
      </div>
      {item.children.map((child) => (
        <TopicTreeBranch key={child.id} item={child} depth={depth + 1} />
      ))}
    </div>
  );
}

export function DiagnosticsView({ report }: { report: DiagnosticsReport }) {
  const overallStyle = LIGHT_META[report.overallTrafficLight];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Aproveitamento geral
          </p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {report.overallTotal > 0 ? `${report.overallAccuracyPct.toFixed(1)}%` : "—"}
            </span>
            {report.overallTotal > 0 ? (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${overallStyle.badge}`}
              >
                {overallStyle.label}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {report.overallCorrect} de {report.overallTotal} questão(ões) correta(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Assuntos críticos (&lt; 50%)
          </p>
          <p className="mt-2 text-2xl font-bold text-rose-600">
            {report.difficultyRanking.filter((t) => t.trafficLight === "RED").length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Exigem revisão prioritária</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Assuntos consolidados (&gt;= 70%)
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">
            {report.difficultyRanking.filter((t) => t.trafficLight === "GREEN").length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Bom domínio demonstrado</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Ranking de dificuldades (do menor ao maior aproveitamento)
          </h3>
        </div>
        {report.difficultyRanking.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Ainda não há respostas suficientes vinculadas a assuntos.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {report.difficultyRanking.slice(0, 10).map((item, idx) => {
              const style = LIGHT_META[item.trafficLight];
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.code ? `${item.code} — ` : ""}
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.correct}/{item.total} acertos
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}
                  >
                    {item.accuracyPct.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Desempenho hierárquico por Assunto e Subassunto
          </h3>
        </div>
        {report.topicTree.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nenhum tópico cadastrado nesta seleção.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {report.topicTree.map((root) => (
              <TopicTreeBranch key={root.id} item={root} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

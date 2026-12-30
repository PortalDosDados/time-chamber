import {
  AlertTriangle,
  ClipboardCheck,
  Compass,
  HelpCircle,
  Layers,
  Plus,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/Banner";
import { LoadingState } from "@/components/LoadingState";
import { formatRpcErrorMessage, rpcCall } from "@/lib/supabase";
import type { AdminDashboardResponse } from "@/types/domain";

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await rpcCall<AdminDashboardResponse>("admin_get_dashboard");
      setData(response);
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao carregar painel."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return <LoadingState message="Carregando visão geral..." />;
  }

  if (error || !data) {
    return (
      <div className="space-y-3">
        <Banner variant="error" message={error ?? "Erro ao carregar painel."} />
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const cards = [
    {
      label: "Eixos de Conhecimento",
      value: data.counts.axes,
      icon: Compass,
      to: "/admin/eixos",
    },
    {
      label: "Tópicos Mapeados",
      value: data.counts.topics,
      icon: Layers,
      to: "/admin/eixos",
    },
    { label: "Estudantes Ativos", value: data.counts.students, icon: Users, to: "/admin/alunos" },
    {
      label: "Questões no Banco",
      value: data.counts.questions,
      icon: HelpCircle,
      to: "/admin/questoes",
    },
    {
      label: "Atividades Publicadas",
      value: data.counts.publishedActivities,
      icon: ClipboardCheck,
      to: "/admin/atividades",
    },
    {
      label: "Tentativas Enviadas",
      value: data.counts.submittedAttempts,
      icon: ClipboardCheck,
      to: "/admin/relatorios",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Visão Geral</h1>
          <p className="text-sm text-slate-600">
            Gerencie eixos de conhecimento, banco de questões, atividades e diagnósticos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/eixos"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4 text-amber-600" aria-hidden="true" />
            Gerenciar Eixos
          </Link>
          <Link
            to="/admin/questoes"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <HelpCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
            Banco de Questões
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-amber-300"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-600">{card.label}</p>
                <Icon className="h-5 w-5 text-amber-600" aria-hidden="true" />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900">{card.value}</p>
            </Link>
          );
        })}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Tópicos que exigem atenção (&lt; 70% de acerto)
            </h2>
          </div>
          <Link
            to="/admin/relatorios"
            className="text-xs font-semibold text-amber-700 hover:underline"
          >
            Ver boletins e diagnósticos
          </Link>
        </div>

        {data.criticalTopics.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Nenhum tópico crítico registrado até o momento ({data.counts.submittedAttempts}{" "}
            tentativa(s) enviada(s)).
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {data.criticalTopics.map((topic) => (
              <div
                key={topic.topicId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {topic.topicCode ? `${topic.topicCode} — ` : ""}
                    {topic.topicName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {topic.axisName} · {topic.correctAnswers}/{topic.totalAnswers} acertos
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      topic.accuracyPct < 50
                        ? "bg-rose-100 text-rose-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {topic.accuracyPct}%
                  </span>
                  <Link
                    to={`/admin/atividades?axisId=${encodeURIComponent(topic.axisId)}&topicId=${encodeURIComponent(topic.topicId)}&mode=PRACTICE`}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Criar atividade de reforço
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

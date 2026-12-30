import { AtSign, Clock, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Banner } from "@/components/Banner";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import {
  FRIENDLY_NETWORK_ERROR_MESSAGE,
  RpcError,
  isNetworkFailure,
  isSupabaseConfigured,
} from "@/lib/supabase";

const loginFormSchema = z.object({
  username: z.string().trim().min(3, "Informe seu nome de usuário."),
  pin: z.string().trim().min(4, "Informe seu PIN com pelo menos 4 caracteres."),
});

interface AuthErrorAlert {
  title?: string;
  message: string;
}

function formatAuthError(err: unknown): AuthErrorAlert {
  const rawMessage =
    err instanceof Error ? err.message : "Não foi possível entrar. Tente novamente.";
  const code = err instanceof RpcError ? err.code : undefined;

  if (code === "NETWORK_ERROR" || isNetworkFailure(rawMessage, code)) {
    return {
      title: "Sem conexão com o servidor",
      message: FRIENDLY_NETWORK_ERROR_MESSAGE,
    };
  }

  if (code === "SUPABASE_NOT_CONFIGURED" || /^SUPABASE_NOT_CONFIGURED\b/i.test(rawMessage)) {
    return {
      title: "Plataforma não configurada",
      message: "O endereço do banco de dados não está configurado neste ambiente.",
    };
  }

  if (/^INVALID_CREDENTIALS\b/i.test(rawMessage)) {
    return {
      title: "Acesso recusado",
      message: "Nome de usuário ou PIN inválidos.",
    };
  }

  if (/\b(USER_INACTIVE|ACCOUNT_DISABLED|INACTIVE)\b/i.test(rawMessage)) {
    return {
      title: "Conta desativada",
      message: "Esta conta está desativada. Procure o administrador.",
    };
  }

  if (/\b(TOO_MANY_ATTEMPTS|ACCOUNT_LOCKED|LOCKED|RATE_LIMIT|RATE_LIMITED)\b/i.test(rawMessage)) {
    return {
      title: "Acesso temporariamente bloqueado",
      message: "Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.",
    };
  }

  return {
    message:
      rawMessage.replace(/^[A-Z_]+:\s*/u, "").trim() || "Não foi possível entrar. Tente novamente.",
  };
}

export function LoginPage() {
  const { user, isLoading, login } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorAlert, setErrorAlert] = useState<AuthErrorAlert | null>(null);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <LoadingState message="Verificando sessão..." />
      </div>
    );
  }

  if (user) {
    return <Navigate to={user.role === "ADMIN" ? "/admin" : "/aluno"} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorAlert(null);

    const parsed = loginFormSchema.safeParse({ username, pin });
    if (!parsed.success) {
      setErrorAlert({ message: parsed.error.issues[0]?.message ?? "Dados inválidos." });
      return;
    }

    setSubmitting(true);
    try {
      const loggedUser = await login(parsed.data.username, parsed.data.pin);
      navigate(loggedUser.role === "ADMIN" ? "/admin" : "/aluno", { replace: true });
    } catch (err) {
      setErrorAlert(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-slate-50 via-amber-50/40 to-slate-100 px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-amber-400">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sala do Templo</h1>
            <p className="text-sm text-slate-600">Eixos de conhecimento e treino focado</p>
          </div>
        </div>

        {!isSupabaseConfigured ? (
          <Banner
            variant="warning"
            title="Supabase não configurado"
            message="Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para habilitar o login."
            className="mt-5"
          />
        ) : null}

        {errorAlert ? (
          <Banner
            variant="error"
            title={errorAlert.title}
            message={errorAlert.message}
            className="mt-5"
          />
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="username" className="block text-sm font-medium text-slate-700">
              Nome de Usuário
            </label>
            <div className="relative mt-1.5">
              <AtSign
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                placeholder="Ex.: ana.clara"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 lowercase placeholder:normal-case placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                disabled={submitting}
              />
            </div>
          </div>

          <div>
            <label htmlFor="pin" className="block text-sm font-medium text-slate-700">
              PIN de Acesso
            </label>
            <div className="relative mt-1.5">
              <LockKeyhole
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="pin"
                name="pin"
                type={showPin ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Digite seu PIN"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                disabled={submitting}
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? "Ocultar PIN" : "Mostrar PIN"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:text-slate-600"
                disabled={submitting}
              >
                {showPin ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Entrando..." : "Entrar na Sala do Templo"}
          </button>
        </form>
      </section>
    </main>
  );
}

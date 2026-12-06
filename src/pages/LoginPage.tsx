import {
  Clock,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
  UserCheck,
  UserPlus,
  AtSign,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Banner } from "@/components/Banner";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import { isSupabaseConfigured } from "@/lib/supabase";

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,31}$/;

const loginFormSchema = z.object({
  username: z.string().trim().min(3, "Informe seu nome de usuário."),
  pin: z.string().trim().min(4, "Informe seu PIN com pelo menos 4 caracteres."),
});

const registerFormSchema = z
  .object({
    displayName: z.string().trim().min(2, "Informe seu nome ou apelido (mínimo 2 caracteres)."),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        USERNAME_REGEX,
        "O usuário deve ter entre 3 e 32 caracteres (letras minúsculas, números, '.', '_' ou '-').",
      ),
    pin: z.string().trim().min(4, "Escolha um PIN com pelo menos 4 caracteres."),
    confirmPin: z.string().trim().min(4, "Confirme o PIN escolhido."),
  })
  .refine((data) => data.pin === data.confirmPin, {
    message: "Os PINs informados não conferem.",
    path: ["confirmPin"],
  });

function formatAuthError(rawMessage: string): string {
  if (/^INVALID_CREDENTIALS\b/i.test(rawMessage)) {
    return "Nome de usuário ou PIN inválidos.";
  }
  if (/^USERNAME_TAKEN\b/i.test(rawMessage)) {
    return "Este nome de usuário já está em uso. Escolha outro.";
  }

  return (
    rawMessage.replace(/^[A-Z_]+:\s*/u, "").trim() || "Não foi possível continuar. Tente novamente."
  );
}

export function LoginPage() {
  const { user, isLoading, login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const switchMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setErrorMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (mode === "login") {
      const parsed = loginFormSchema.safeParse({ username, pin });
      if (!parsed.success) {
        setErrorMessage(parsed.error.issues[0]?.message ?? "Dados inválidos.");
        return;
      }

      setSubmitting(true);
      try {
        const loggedUser = await login(parsed.data.username, parsed.data.pin);
        navigate(loggedUser.role === "ADMIN" ? "/admin" : "/aluno", { replace: true });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Não foi possível entrar. Tente novamente.";
        setErrorMessage(formatAuthError(message));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const parsed = registerFormSchema.safeParse({
      displayName,
      username,
      pin,
      confirmPin,
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Dados inválidos.");
      return;
    }

    setSubmitting(true);
    try {
      const createdUser = await register(
        parsed.data.username,
        parsed.data.displayName,
        parsed.data.pin,
      );
      navigate(createdUser.role === "ADMIN" ? "/admin" : "/aluno", { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível concluir o cadastro.";
      setErrorMessage(formatAuthError(message));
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

        <div
          role="tablist"
          aria-label="Modo de acesso"
          className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => switchMode("login")}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
              mode === "login"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => switchMode("register")}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
              mode === "register"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Criar Conta
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <Banner
            variant="warning"
            title="Supabase não configurado"
            message="Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para habilitar o login."
            className="mt-5"
          />
        ) : null}

        {errorMessage ? <Banner variant="error" message={errorMessage} className="mt-5" /> : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          {mode === "register" ? (
            <div>
              <label htmlFor="display-name" className="block text-sm font-medium text-slate-700">
                Nome ou Apelido
              </label>
              <input
                id="display-name"
                name="displayName"
                type="text"
                autoComplete="name"
                placeholder="Ex.: Ana Clara"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                disabled={submitting}
              />
            </div>
          ) : null}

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
            {mode === "register" ? (
              <p className="mt-1 text-xs text-slate-500">
                De 3 a 32 caracteres: letras minúsculas, números, ponto, traço ou underline.
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="pin" className="block text-sm font-medium text-slate-700">
              {mode === "register" ? "Escolha um PIN" : "PIN de Acesso"}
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
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                placeholder="Mínimo 4 caracteres"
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

          {mode === "register" ? (
            <div>
              <label htmlFor="confirm-pin" className="block text-sm font-medium text-slate-700">
                Confirmar PIN
              </label>
              <input
                id="confirm-pin"
                name="confirmPin"
                type={showPin ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Repita seu PIN"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
                disabled={submitting}
              />
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? mode === "register"
                ? "Criando conta..."
                : "Entrando..."
              : mode === "register"
                ? "Criar conta e entrar"
                : "Entrar na Sala do Templo"}
          </button>
        </form>

        <div className="mt-6 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <p>
            Plataforma privada sem coleta de e-mail, CPF ou telefone. Guarde seu nome de usuário e
            PIN com segurança.
          </p>
        </div>
      </section>
    </main>
  );
}

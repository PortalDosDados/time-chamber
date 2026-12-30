import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { Banner } from "@/components/Banner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { formatRpcErrorMessage } from "@/lib/supabase";

const pinSchema = z
  .object({
    currentPin: z.string().min(4, "Informe seu PIN atual."),
    newPin: z.string().min(4, "O novo PIN deve ter pelo menos 4 caracteres."),
    confirmPin: z.string().min(4, "Confirme o novo PIN."),
  })
  .refine((value) => value.newPin === value.confirmPin, {
    message: "Os novos PINs não conferem.",
    path: ["confirmPin"],
  });

export function StudentProfilePage() {
  const { user, changePassword, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsed = pinSchema.safeParse({ currentPin, newPin, confirmPin });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
      return;
    }

    setSaving(true);
    try {
      await changePassword(parsed.data.currentPin, parsed.data.newPin);
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      showToast({
        type: "success",
        title: "PIN atualizado!",
        message: "Use seu novo PIN no próximo acesso à Sala do Templo.",
      });
    } catch (err) {
      setError(formatRpcErrorMessage(err, "Erro ao alterar PIN."));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    if (!window.confirm("Deseja realmente sair da sua conta?")) return;
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
          Identificação na Sala do Templo
        </p>
        <h1 className="mt-1 text-xl font-bold text-slate-900">{user?.displayName}</h1>
        <p className="mt-2 inline-block rounded-lg bg-slate-100 px-3 py-1 font-mono text-sm font-bold text-slate-800">
          @{user?.username}
        </p>
        <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          <span>Conta privada sem e-mail, CPF ou telefone armazenados.</span>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Alterar meu PIN</h2>
        </div>

        {error ? <Banner variant="error" message={error} /> : null}

        <div>
          <label htmlFor="student-current-pin" className="block text-sm font-medium text-slate-700">
            PIN atual
          </label>
          <input
            id="student-current-pin"
            type="password"
            value={currentPin}
            onChange={(e) => setCurrentPin(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="student-new-pin" className="block text-sm font-medium text-slate-700">
            Novo PIN
          </label>
          <input
            id="student-new-pin"
            type="password"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="student-confirm-pin" className="block text-sm font-medium text-slate-700">
            Confirmar novo PIN
          </label>
          <input
            id="student-confirm-pin"
            type="password"
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {saving ? "Salvando..." : "Atualizar PIN"}
        </button>
      </form>

      <button
        type="button"
        onClick={() => void handleLogout()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        Sair da conta
      </button>
    </div>
  );
}

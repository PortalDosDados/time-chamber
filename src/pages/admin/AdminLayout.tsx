import {
  BarChart3,
  ClipboardCheck,
  Clock,
  Compass,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Banner } from "@/components/Banner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { formatRpcErrorMessage } from "@/lib/supabase";

const NAV_ITEMS = [
  { to: "/admin", label: "Visão Geral", icon: LayoutDashboard },
  { to: "/admin/eixos", label: "Eixos de Conhecimento", icon: Compass },
  { to: "/admin/alunos", label: "Estudantes", icon: Users },
  { to: "/admin/questoes", label: "Banco de Questões", icon: HelpCircle },
  { to: "/admin/atividades", label: "Atividades", icon: ClipboardCheck },
  { to: "/admin/relatorios", label: "Boletins e Diagnóstico", icon: BarChart3 },
] as const;

function isNavItemActive(to: string, pathname: string): boolean {
  if (to === "/admin/eixos") {
    return pathname === "/admin/eixos" || pathname.startsWith("/admin/eixos/");
  }
  return pathname === to;
}

const changePinSchema = z
  .object({
    currentPin: z.string().min(4, "Informe o PIN atual."),
    newPin: z.string().min(4, "O novo PIN deve ter pelo menos 4 caracteres."),
    confirmPin: z.string().min(4, "Confirme o novo PIN."),
  })
  .refine((data) => data.newPin === data.confirmPin, {
    message: "Os novos PINs não conferem.",
    path: ["confirmPin"],
  });

export function AdminLayout() {
  const { user, logout, changePassword } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);

  useEffect(() => {
    if (!pinModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPinModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pinModalOpen]);

  const handleLogout = async () => {
    if (!window.confirm("Deseja realmente sair da sua conta?")) return;
    await logout();
    navigate("/login", { replace: true });
  };

  const handleChangePin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPinError(null);
    const parsed = changePinSchema.safeParse({ currentPin, newPin, confirmPin });
    if (!parsed.success) {
      setPinError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
      return;
    }

    setPinSaving(true);
    try {
      await changePassword(parsed.data.currentPin, parsed.data.newPin);
      showToast({
        type: "success",
        title: "PIN atualizado",
        message: "Seu PIN de administrador foi alterado.",
      });
      setPinModalOpen(false);
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
    } catch (err) {
      setPinError(formatRpcErrorMessage(err, "Erro ao atualizar PIN."));
    } finally {
      setPinSaving(false);
    }
  };

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-white">Sala do Templo</p>
          <p className="truncate text-xs text-slate-400">Painel Administrativo</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(item.to, location.pathname);
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}

        <div className="mt-2 space-y-1 border-t border-slate-800 pt-2">
          <button
            type="button"
            onClick={() => {
              setPinError(null);
              setPinModalOpen(true);
              setDrawerOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Trocar Senha</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-300 transition hover:bg-slate-800 hover:text-rose-200"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Sair</span>
          </button>
        </div>
      </nav>

      <div className="border-t border-slate-800 px-4 py-3 text-xs text-slate-300">
        <p className="truncate font-semibold text-white">{user?.displayName}</p>
        <p className="font-mono text-amber-400">@{user?.username}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <aside className="no-print hidden w-64 shrink-0 bg-slate-900 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        {navContent}
      </aside>

      {drawerOpen ? (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-slate-900">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Fechar menu"
              className="absolute top-3 right-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            {navContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-base font-bold text-slate-900">Sala do Templo</span>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
            @{user?.username}
          </span>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      {pinModalOpen ? (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-pin-modal-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="admin-pin-modal-title" className="text-lg font-bold text-slate-900">
                Alterar PIN do Administrador
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setPinModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {pinError ? <Banner variant="error" message={pinError} className="mt-4" /> : null}
            <form onSubmit={handleChangePin} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="admin-current-pin"
                  className="block text-sm font-medium text-slate-700"
                >
                  PIN atual
                </label>
                <input
                  id="admin-current-pin"
                  type="password"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="admin-new-pin" className="block text-sm font-medium text-slate-700">
                  Novo PIN
                </label>
                <input
                  id="admin-new-pin"
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-confirm-pin"
                  className="block text-sm font-medium text-slate-700"
                >
                  Confirmar novo PIN
                </label>
                <input
                  id="admin-confirm-pin"
                  type="password"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pinSaving}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {pinSaving ? "Salvando..." : "Salvar PIN"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

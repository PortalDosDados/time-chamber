import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownContent } from "@/components/MarkdownContent";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { LoginPage } from "@/pages/LoginPage";

const mockRpcCall = vi.fn();

vi.mock("@/lib/supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase")>();
  return {
    ...actual,
    isSupabaseConfigured: true,
    rpcCall: (...args: unknown[]) => mockRpcCall(...args),
  };
});

function renderLogin() {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={["/login"]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/aluno" element={<div>Área do Estudante</div>} />
            <Route path="/admin" element={<div>Painel Administrativo</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>,
  );
}

describe("Frontend — LoginPage (Entrar + Criar Conta) e MarkdownContent", () => {
  beforeEach(() => {
    mockRpcCall.mockReset();
    window.localStorage.clear();
  });

  it("faz login por nome de usuário sem coletar e-mail e redireciona", async () => {
    mockRpcCall.mockResolvedValueOnce({
      token: "tok-123",
      user: {
        id: "u-1",
        username: "maria.silva",
        displayName: "Maria Silva",
        role: "STUDENT",
      },
    });

    renderLogin();

    expect(screen.getByRole("heading", { name: /Sala do Templo/i })).toBeTruthy();
    expect(screen.queryByPlaceholderText(/e-mail/i)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Nome de Usuário/i), {
      target: { value: "MARIA.SILVA" },
    });
    fireEvent.change(screen.getByLabelText(/PIN de Acesso/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Entrar na Sala do Templo/i }));

    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith(
        "auth_login",
        { p_username: "maria.silva", p_pin: "123456" },
        { skipAuthToken: true },
      );
      expect(screen.getByText("Área do Estudante")).toBeTruthy();
    });
  });

  it("permite auto-cadastro na aba Criar Conta via auth_register e redireciona para /aluno", async () => {
    mockRpcCall.mockResolvedValueOnce({
      token: "tok-reg",
      user: {
        id: "u-2",
        username: "ana.clara",
        displayName: "Ana Clara",
        role: "STUDENT",
      },
    });

    renderLogin();

    fireEvent.click(screen.getByRole("tab", { name: /Criar Conta/i }));

    fireEvent.change(screen.getByLabelText(/Nome ou Apelido/i), {
      target: { value: "Ana Clara" },
    });
    fireEvent.change(screen.getByLabelText(/Nome de Usuário/i), {
      target: { value: "Ana.Clara" },
    });
    fireEvent.change(screen.getByLabelText(/^Escolha um PIN$/i), {
      target: { value: "987654" },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar PIN/i), {
      target: { value: "987654" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Criar conta e entrar/i }));

    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith(
        "auth_register",
        {
          p_username: "ana.clara",
          p_display_name: "Ana Clara",
          p_pin: "987654",
        },
        { skipAuthToken: true },
      );
      expect(screen.getByText("Área do Estudante")).toBeTruthy();
    });
  });

  it("renderiza Markdown com GFM/código sem executar HTML bruto (anti-XSS)", () => {
    const { container } = render(
      <MarkdownContent
        content={
          "Pergunta de teste\n\n```js\nconst x = 42;\n```\n\n| Col1 | Col2 |\n| --- | --- |\n| A | B |\n\n<script>alert('xss')</script>"
        }
      />,
    );

    expect(screen.getByText(/Pergunta de teste/)).toBeTruthy();
    expect(container.querySelector("table")).not.toBeNull();
    expect(container.querySelector("pre code")).not.toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  it("remove prefixo técnico do erro, aplica trim no PIN e alterna exibição do PIN", async () => {
    mockRpcCall.mockRejectedValueOnce(
      new Error("INVALID_CREDENTIALS: Nome de usuário ou PIN inválidos."),
    );

    renderLogin();

    const pinInput = screen.getByLabelText(/PIN de Acesso/i) as HTMLInputElement;
    expect(pinInput.type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: /Mostrar PIN/i }));
    expect(pinInput.type).toBe("text");

    fireEvent.click(screen.getByRole("button", { name: /Ocultar PIN/i }));
    expect(pinInput.type).toBe("password");

    fireEvent.change(screen.getByLabelText(/Nome de Usuário/i), {
      target: { value: "maria.silva" },
    });
    fireEvent.change(pinInput, {
      target: { value: " 123456 " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Entrar na Sala do Templo/i }));

    await waitFor(() => {
      expect(mockRpcCall).toHaveBeenCalledWith(
        "auth_login",
        { p_username: "maria.silva", p_pin: "123456" },
        { skipAuthToken: true },
      );
      expect(screen.queryByText(/INVALID_CREDENTIALS/i)).toBeNull();
      expect(screen.getByText(/Nome de usuário ou PIN inválidos/i)).toBeTruthy();
    });
  });
});

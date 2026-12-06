import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "@/App";
import { RpcError, rpcCall } from "@/lib/supabase";

describe("Sala do Templo — smoke test da aplicação", () => {
  it("renderiza a identidade Sala do Templo na tela de login inicial", async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Sala do Templo/i })).toBeTruthy();
    });
  });

  it("lança RpcError tipado ao chamar rpcCall sem Supabase configurado", async () => {
    await expect(rpcCall("auth_me")).rejects.toBeInstanceOf(RpcError);
  });
});

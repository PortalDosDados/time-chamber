import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRpc = vi.fn();
const mockUpload = vi.fn();
const mockGetPublicUrl = vi.fn();
const mockCreateClient = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

async function loadSupabaseModule(configured = true) {
  vi.resetModules();
  if (configured) {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-anon-key");
    vi.stubEnv("VITE_SUPABASE_STORAGE_BUCKET", "question-images");
  } else {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
  }

  mockCreateClient.mockImplementation(() => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => mockUpload(...args),
        getPublicUrl: (...args: unknown[]) => mockGetPublicUrl(...args),
      }),
    },
  }));

  return import("@/lib/supabase");
}

function makeFile(name: string, type: string, sizeBytes: number): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: sizeBytes });
  return file;
}

describe("Cliente Supabase (`src/lib/supabase.ts`)", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockUpload.mockReset();
    mockGetPublicUrl.mockReset();
    mockCreateClient.mockReset();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("falha com SUPABASE_NOT_CONFIGURED em rpcCall e uploadQuestionImage quando variáveis não estão definidas", async () => {
    const mod = await loadSupabaseModule(false);

    expect(mod.isSupabaseConfigured).toBe(false);
    expect(mod.supabase).toBeNull();

    await expect(mod.rpcCall("auth_me")).rejects.toMatchObject({
      name: "RpcError",
      code: "SUPABASE_NOT_CONFIGURED",
      isAuthError: false,
    });

    const file = makeFile("diagrama.png", "image/png", 128);
    await expect(mod.uploadQuestionImage(file)).rejects.toMatchObject({
      name: "RpcError",
      code: "SUPABASE_NOT_CONFIGURED",
      isAuthError: false,
    });
  });

  it("gerencia token no localStorage e tolera indisponibilidade de armazenamento", async () => {
    const mod = await loadSupabaseModule(true);

    expect(mod.getStoredSessionToken()).toBeNull();
    mod.setStoredSessionToken("tok-abc");
    expect(mod.getStoredSessionToken()).toBe("tok-abc");
    mod.clearStoredSessionToken();
    expect(mod.getStoredSessionToken()).toBeNull();

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    expect(mod.getStoredSessionToken()).toBeNull();
    expect(() => mod.setStoredSessionToken("tok-xyz")).not.toThrow();
    expect(() => mod.clearStoredSessionToken()).not.toThrow();
  });

  it("formata mensagens de erro RPC removendo prefixos técnicos", async () => {
    const mod = await loadSupabaseModule(true);

    expect(mod.formatRpcErrorMessage(new Error("VALIDATION_ERROR: Título obrigatório."))).toBe(
      "Título obrigatório.",
    );
    expect(mod.formatRpcErrorMessage("RATE_LIMITED: Aguarde alguns minutos.")).toBe(
      "Aguarde alguns minutos.",
    );
    expect(mod.formatRpcErrorMessage({ message: "NOT_FOUND: Registro ausente." })).toBe(
      "Registro ausente.",
    );
    expect(mod.formatRpcErrorMessage(new Error("INVALID_CREDENTIALS: "), "Fallback")).toBe(
      "Fallback",
    );
    expect(mod.formatRpcErrorMessage(null, "Erro padrão")).toBe("Erro padrão");
  });

  it("cobre fluxos de rpcCall: token ausente, skipAuthToken, sucesso, rede, sessão expirada, erro genérico e data undefined", async () => {
    const mod = await loadSupabaseModule(true);
    const onExpired = vi.fn();
    mod.registerSessionExpiredHandler(onExpired);

    await expect(mod.rpcCall("student_get_dashboard")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      isAuthError: true,
    });
    expect(onExpired).toHaveBeenCalledTimes(1);

    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    await expect(
      mod.rpcCall<{ ok: boolean }>("auth_login", { p_username: "ana" }, { skipAuthToken: true }),
    ).resolves.toEqual({ ok: true });
    expect(mockRpc).toHaveBeenLastCalledWith("auth_login", { p_username: "ana" });

    mod.setStoredSessionToken("sess-1");
    mockRpc.mockResolvedValueOnce({ data: { items: [1, 2] }, error: null });
    await expect(
      mod.rpcCall<{ items: number[] }>("student_get_dashboard", { p_axis_id: "ax-1" }),
    ).resolves.toEqual({ items: [1, 2] });
    expect(mockRpc).toHaveBeenLastCalledWith("student_get_dashboard", {
      p_axis_id: "ax-1",
      p_token: "sess-1",
    });

    mockRpc.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(mod.rpcCall("student_get_dashboard")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      isNetworkError: true,
      message: mod.FRIENDLY_NETWORK_ERROR_MESSAGE,
    });

    mockRpc.mockRejectedValueOnce(new Error("Falha inesperada"));
    await expect(mod.rpcCall("student_get_dashboard")).rejects.toMatchObject({
      code: "RPC_EXCEPTION",
      isAuthError: false,
      message: "Falha inesperada",
    });

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "", message: "ERR_NAME_NOT_RESOLVED" },
    });
    await expect(mod.rpcCall("student_get_dashboard")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      isNetworkError: true,
      message: mod.FRIENDLY_NETWORK_ERROR_MESSAGE,
    });

    onExpired.mockClear();
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "SESSION_EXPIRED: Sessão expirada." },
    });
    await expect(mod.rpcCall("student_get_dashboard")).rejects.toMatchObject({
      code: "P0001",
      isAuthError: true,
    });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(mod.getStoredSessionToken()).toBeNull();

    mod.setStoredSessionToken("sess-2");
    onExpired.mockClear();
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "VALIDATION_ERROR: Nota inválida." },
    });
    await expect(mod.rpcCall("admin_upsert_axis")).rejects.toMatchObject({
      code: "P0001",
      isAuthError: false,
      message: "VALIDATION_ERROR: Nota inválida.",
    });
    expect(onExpired).not.toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({ data: undefined, error: null });
    await expect(mod.rpcCall("student_get_dashboard")).rejects.toMatchObject({
      code: "UNEXPECTED_RESPONSE",
      isAuthError: false,
    });
  });

  it("cobre uploadQuestionImage: token ausente, MIME inválido, tamanho > 5MB, erros de auth/rede/storage e sucesso", async () => {
    const mod = await loadSupabaseModule(true);
    const onExpired = vi.fn();
    mod.registerSessionExpiredHandler(onExpired);

    const validFile = makeFile("questao 1.png", "image/png", 1024);

    await expect(mod.uploadQuestionImage(validFile)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      isAuthError: true,
    });
    expect(onExpired).toHaveBeenCalledTimes(1);

    mod.setStoredSessionToken("adm-token");

    const invalidMime = makeFile("doc.svg", "image/svg+xml", 512);
    await expect(mod.uploadQuestionImage(invalidMime)).rejects.toThrow(
      "Formato inválido. Envie PNG, JPG, WEBP ou GIF.",
    );

    const oversized = makeFile("grande.jpg", "image/jpeg", 5 * 1024 * 1024 + 1);
    await expect(mod.uploadQuestionImage(oversized)).rejects.toThrow(
      "A imagem ultrapassa o limite máximo de 5 MB.",
    );

    onExpired.mockClear();
    mockUpload.mockResolvedValueOnce({ error: { message: "UNAUTHORIZED: invalid token" } });
    await expect(mod.uploadQuestionImage(validFile)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      isAuthError: true,
    });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(mod.getStoredSessionToken()).toBeNull();

    mod.setStoredSessionToken("adm-token");
    mockUpload.mockResolvedValueOnce({ error: { message: "Failed to fetch" } });
    await expect(mod.uploadQuestionImage(validFile)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      isNetworkError: true,
      message: mod.FRIENDLY_NETWORK_ERROR_MESSAGE,
    });

    mockUpload.mockResolvedValueOnce({ error: { message: "Bucket not found" } });
    await expect(mod.uploadQuestionImage(validFile)).rejects.toThrow(
      "Falha ao enviar imagem: Bucket not found",
    );

    onExpired.mockClear();
    mockUpload.mockRejectedValueOnce(new Error("SESSION_EXPIRED"));
    await expect(mod.uploadQuestionImage(validFile)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      isAuthError: true,
    });
    expect(onExpired).toHaveBeenCalledTimes(1);

    mod.setStoredSessionToken("adm-token");
    mockUpload.mockRejectedValueOnce(new TypeError("NetworkError when attempting to fetch"));
    await expect(mod.uploadQuestionImage(validFile)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      isNetworkError: true,
    });

    mockUpload.mockRejectedValueOnce(new Error("Disk full"));
    await expect(mod.uploadQuestionImage(validFile)).rejects.toThrow(
      "Falha ao enviar imagem: Disk full",
    );

    mockUpload.mockResolvedValueOnce({ error: null });
    mockGetPublicUrl.mockReturnValueOnce({
      data: { publicUrl: "https://cdn.example.com/questions/questao_1.png" },
    });
    await expect(mod.uploadQuestionImage(validFile)).resolves.toBe(
      "https://cdn.example.com/questions/questao_1.png",
    );
    expect(mockCreateClient).toHaveBeenLastCalledWith(
      "https://example.supabase.co",
      "test-anon-key",
      expect.objectContaining({
        global: { headers: { "x-session-token": "adm-token" } },
      }),
    );
  });
});

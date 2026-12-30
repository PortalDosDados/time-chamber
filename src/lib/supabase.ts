import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? "";

export const STORAGE_BUCKET =
  import.meta.env.VITE_SUPABASE_STORAGE_BUCKET?.trim() || "question-images";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

const SESSION_TOKEN_STORAGE_KEY = "sala_do_templo_session_token";

let sessionExpiredHandler: (() => void) | null = null;

export function getStoredSessionToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignora falha de armazenamento em ambientes com localStorage restrito
  }
}

export function clearStoredSessionToken(): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    // Ignora falha de armazenamento em ambientes com localStorage restrito
  }
}

export function registerSessionExpiredHandler(cb: (() => void) | null): void {
  sessionExpiredHandler = cb;
}

export class RpcError extends Error {
  readonly code?: string;
  readonly isAuthError: boolean;
  readonly isNetworkError: boolean;

  constructor(
    message: string,
    options?: { code?: string; isAuthError?: boolean; isNetworkError?: boolean },
  ) {
    super(message);
    this.name = "RpcError";
    this.code = options?.code;
    this.isAuthError = Boolean(options?.isAuthError);
    this.isNetworkError = Boolean(options?.isNetworkError);
  }
}

const AUTH_ERROR_MARKERS = ["SESSION_EXPIRED", "AUTH_REQUIRED", "INVALID_SESSION", "UNAUTHORIZED"];
const NETWORK_ERROR_MARKERS = [
  "FAILED TO FETCH",
  "NETWORKERROR",
  "LOAD FAILED",
  "FETCH FAILED",
  "ERR_NAME_NOT_RESOLVED",
  "ERR_INTERNET_DISCONNECTED",
  "NETWORK REQUEST FAILED",
];

export const FRIENDLY_NETWORK_ERROR_MESSAGE =
  "Não foi possível conectar ao servidor. Verifique sua internet, se sua rede/DNS permite o acesso ao banco de dados ou tente novamente em alguns instantes.";

export function formatRpcErrorMessage(
  err: unknown,
  fallback = "Não foi possível concluir a operação.",
): string {
  let raw = "";
  if (err instanceof Error) {
    raw = err.message;
  } else if (typeof err === "string") {
    raw = err;
  } else if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    raw = (err as { message: string }).message;
  }

  const cleaned = raw.replace(/^[A-Z][A-Z0-9_]*:\s*/, "").trim();
  return cleaned || fallback;
}

function isAuthenticationFailure(message: string, code?: string): boolean {
  const normalized = `${code ?? ""} ${message}`.toUpperCase();
  return AUTH_ERROR_MARKERS.some((marker) => normalized.includes(marker));
}

export function isNetworkFailure(message: string, code?: string): boolean {
  const normalized = `${code ?? ""} ${message}`.toUpperCase();
  return NETWORK_ERROR_MARKERS.some((marker) => normalized.includes(marker));
}

export interface RpcCallOptions {
  skipAuthToken?: boolean;
}

export async function rpcCall<T>(
  fnName: string,
  params: Record<string, unknown> = {},
  options?: RpcCallOptions,
): Promise<T> {
  if (!supabase) {
    throw new RpcError(
      "Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.",
      { code: "SUPABASE_NOT_CONFIGURED", isAuthError: false },
    );
  }

  const payload: Record<string, unknown> = { ...params };

  if (!options?.skipAuthToken) {
    const token = getStoredSessionToken();
    if (!token) {
      clearStoredSessionToken();
      sessionExpiredHandler?.();
      throw new RpcError("Sessão não encontrada. Faça login novamente.", {
        code: "AUTH_REQUIRED",
        isAuthError: true,
      });
    }
    payload.p_token = token;
  }

  let result: Awaited<ReturnType<typeof supabase.rpc>>;
  try {
    result = await supabase.rpc(fnName, payload);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (isNetworkFailure(raw)) {
      throw new RpcError(FRIENDLY_NETWORK_ERROR_MESSAGE, {
        code: "NETWORK_ERROR",
        isAuthError: false,
        isNetworkError: true,
      });
    }
    throw new RpcError(raw || "Erro inesperado ao comunicar com o servidor.", {
      code: "RPC_EXCEPTION",
      isAuthError: false,
    });
  }

  const { data, error } = result ?? {};

  if (error) {
    if (isNetworkFailure(error.message, error.code)) {
      throw new RpcError(FRIENDLY_NETWORK_ERROR_MESSAGE, {
        code: "NETWORK_ERROR",
        isAuthError: false,
        isNetworkError: true,
      });
    }
    const authFailure = isAuthenticationFailure(error.message, error.code);
    if (authFailure) {
      clearStoredSessionToken();
      sessionExpiredHandler?.();
    }
    throw new RpcError(error.message, {
      code: error.code,
      isAuthError: authFailure,
    });
  }

  if (data === undefined) {
    throw new RpcError("Resposta inesperada do servidor.", {
      code: "UNEXPECTED_RESPONSE",
      isAuthError: false,
    });
  }

  return data as T;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function uploadQuestionImage(file: File): Promise<string> {
  if (!isSupabaseConfigured || !supabase) {
    throw new RpcError(
      "Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.",
      { code: "SUPABASE_NOT_CONFIGURED", isAuthError: false },
    );
  }

  const token = getStoredSessionToken();
  if (!token) {
    clearStoredSessionToken();
    sessionExpiredHandler?.();
    throw new RpcError("Sessão expirada. Faça login novamente.", {
      code: "AUTH_REQUIRED",
      isAuthError: true,
    });
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new Error("Formato inválido. Envie PNG, JPG, WEBP ou GIF.");
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("A imagem ultrapassa o limite máximo de 5 MB.");
  }

  const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
  const objectPath = `questions/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizedName}`;

  const uploadClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        "x-session-token": token,
      },
    },
  });

  let error: { message: string } | null = null;
  try {
    const uploadResult = await uploadClient.storage.from(STORAGE_BUCKET).upload(objectPath, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type,
    });
    error = uploadResult.error;
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (isAuthenticationFailure(raw)) {
      clearStoredSessionToken();
      sessionExpiredHandler?.();
      throw new RpcError(raw, {
        code: "AUTH_REQUIRED",
        isAuthError: true,
      });
    }
    if (isNetworkFailure(raw)) {
      throw new RpcError(FRIENDLY_NETWORK_ERROR_MESSAGE, {
        code: "NETWORK_ERROR",
        isNetworkError: true,
      });
    }
    throw new Error(`Falha ao enviar imagem: ${raw}`);
  }

  if (error) {
    if (isAuthenticationFailure(error.message)) {
      clearStoredSessionToken();
      sessionExpiredHandler?.();
      throw new RpcError(error.message, {
        code: "AUTH_REQUIRED",
        isAuthError: true,
      });
    }
    if (isNetworkFailure(error.message)) {
      throw new RpcError(FRIENDLY_NETWORK_ERROR_MESSAGE, {
        code: "NETWORK_ERROR",
        isNetworkError: true,
      });
    }
    throw new Error(`Falha ao enviar imagem: ${error.message}`);
  }

  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(objectPath);
  return data.publicUrl;
}

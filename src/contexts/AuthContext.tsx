import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  RpcError,
  clearStoredSessionToken,
  getStoredSessionToken,
  isSupabaseConfigured,
  registerSessionExpiredHandler,
  rpcCall,
  setStoredSessionToken,
} from "@/lib/supabase";
import type { AuthSession, SessionUser } from "@/types/domain";

interface AuthContextValue {
  user: SessionUser | null;
  isLoading: boolean;
  login: (username: string, pin: string) => Promise<SessionUser>;
  register: (username: string, displayName: string, pin: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  changePassword: (currentPin: string, newPin: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(isSupabaseConfigured && getStoredSessionToken()),
  );

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      setUser(null);
    });

    return () => {
      registerSessionExpiredHandler(null);
    };
  }, []);

  useEffect(() => {
    const token = getStoredSessionToken();
    if (!token || !isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    rpcCall<{ user: SessionUser }>("auth_me")
      .then((res) => {
        if (!cancelled) {
          setUser(res.user);
        }
      })
      .catch(() => {
        clearStoredSessionToken();
        if (!cancelled) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username: string, pin: string): Promise<SessionUser> => {
    const session = await rpcCall<AuthSession>(
      "auth_login",
      {
        p_username: username.trim().toLowerCase(),
        p_pin: pin.trim(),
      },
      { skipAuthToken: true },
    );

    setStoredSessionToken(session.token);
    setUser(session.user);
    return session.user;
  }, []);

  const register = useCallback(
    async (username: string, displayName: string, pin: string): Promise<SessionUser> => {
      const session = await rpcCall<AuthSession>(
        "auth_register",
        {
          p_username: username.trim().toLowerCase(),
          p_display_name: displayName.trim(),
          p_pin: pin.trim(),
        },
        { skipAuthToken: true },
      );

      setStoredSessionToken(session.token);
      setUser(session.user);
      return session.user;
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    const token = getStoredSessionToken();
    clearStoredSessionToken();
    setUser(null);

    if (token && isSupabaseConfigured) {
      try {
        await rpcCall<{ ok: boolean }>("auth_logout", { p_token: token }, { skipAuthToken: true });
      } catch (err) {
        if (!(err instanceof RpcError && err.isAuthError)) {
          // Limpeza local já foi efetuada
        }
      }
    }
  }, []);

  const changePassword = useCallback(async (currentPin: string, newPin: string): Promise<void> => {
    await rpcCall<{ ok: boolean }>("auth_change_password", {
      p_current_pin: currentPin.trim(),
      p_new_pin: newPin.trim(),
    });
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  }
  return ctx;
}

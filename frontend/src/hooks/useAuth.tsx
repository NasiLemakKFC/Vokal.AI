"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { LOCAL_USER, type AuthUser } from "@/lib/authConfig";

export type { AuthUser };

interface AuthContextValue {
  user: AuthUser | null;
  authEnabled: boolean;
  loading: boolean;
  setUser: (user: AuthUser | null) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface FetchMeResult {
  user: AuthUser | null;
  authEnabled: boolean;
}

async function fetchMe(fallbackAuthEnabled: boolean): Promise<FetchMeResult> {
  try {
    const res = await fetch("/api/auth/me", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as {
      user?: AuthUser | null;
      authEnabled?: boolean;
    } | null;
    const authEnabled =
      typeof data?.authEnabled === "boolean"
        ? data.authEnabled
        : fallbackAuthEnabled;
    if (!authEnabled) {
      return { user: data?.user ?? LOCAL_USER, authEnabled: false };
    }
    if (!res.ok) return { user: null, authEnabled: true };
    return { user: data?.user ?? null, authEnabled: true };
  } catch {
    return fallbackAuthEnabled
      ? { user: null, authEnabled: true }
      : { user: LOCAL_USER, authEnabled: false };
  }
}

export function AuthProvider({
  children,
  initialAuthEnabled = false,
}: {
  children: React.ReactNode;
  initialAuthEnabled?: boolean;
}) {
  const router = useRouter();
  const [authEnabled, setAuthEnabled] = useState(initialAuthEnabled);
  const [user, setUser] = useState<AuthUser | null>(
    initialAuthEnabled ? null : LOCAL_USER
  );
  const [loading, setLoading] = useState(initialAuthEnabled);

  const refreshUser = useCallback(async () => {
    const next = await fetchMe(authEnabled);
    setAuthEnabled(next.authEnabled);
    setUser(next.user);
    setLoading(false);
  }, [authEnabled]);

  useEffect(() => {
    let active = true;
    void fetchMe(initialAuthEnabled).then((next) => {
      if (!active) return;
      setAuthEnabled(next.authEnabled);
      setUser(next.user);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [initialAuthEnabled]);

  const logout = useCallback(async () => {
    if (!authEnabled) return;
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } finally {
      setUser(null);
      router.replace("/login");
    }
  }, [authEnabled, router]);

  return (
    <AuthContext.Provider
      value={{ user, authEnabled, loading, setUser, refreshUser, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>.");
  }
  return ctx;
}

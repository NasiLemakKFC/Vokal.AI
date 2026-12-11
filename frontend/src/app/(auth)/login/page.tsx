"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandMark from "@/components/ui/BrandMark";
import { useAuth, type AuthUser } from "@/hooks/useAuth";

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, setUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/");
    }
  }, [loading, user, router]);

  const handleDemoLogin = async () => {
    if (submitting || demoSubmitting) return;
    setError(null);
    setDemoSubmitting(true);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        credentials: "include",
      });
      const data = (await res.json().catch(() => null)) as {
        user?: AuthUser;
        error?: string;
      } | null;

      if (!res.ok || !data?.user) {
        setError(data?.error || "Could not start demo session.");
        return;
      }

      setUser(data.user);
      router.replace("/");
    } catch {
      setError("Network error while starting demo session. Please try again.");
    } finally {
      setDemoSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const data = (await res.json().catch(() => null)) as {
        user?: AuthUser;
        error?: string;
      } | null;

      if (!res.ok || !data?.user) {
        setError(data?.error || "Could not sign in.");
        return;
      }

      setUser(data.user);
      router.replace("/");
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || user) {
    return (
      <div className="min-h-screen bg-[var(--ground)] text-[var(--muted)] flex items-center justify-center text-[14px]">
        Loading…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--ground)] text-[var(--text)] flex items-center justify-center p-4">
      <div className="w-full max-w-[440px] space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="flex items-center gap-2.5">
            <BrandMark size={28} />
            <span className="text-[18px] font-semibold text-[var(--text)]">
              Vokal.ai
            </span>
          </div>
          <p className="text-[13px] text-[var(--muted)] max-w-[360px]">
            Real-time STAR behavioral interview studio with voice &amp; vision coaching
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--surface)] border border-[var(--border)] text-[11px] font-medium text-[var(--text-secondary)]">
              <span className="material-symbols-outlined text-[13px] text-[var(--positive)]">
                videocam
              </span>
              On-device eye &amp; posture AI
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--surface)] border border-[var(--border)] text-[11px] font-medium text-[var(--text-secondary)]">
              <span className="material-symbols-outlined text-[13px] text-[var(--accent-ink)]">
                graphic_eq
              </span>
              Malaysian English Whisper
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--surface)] border border-[var(--border)] text-[11px] font-medium text-[var(--text-secondary)]">
              <span className="material-symbols-outlined text-[13px] text-[var(--accent-ink)]">
                auto_awesome
              </span>
              STAR rubric &amp; rewrites
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="card space-y-4">
          <div className="space-y-1">
            <h1 className="text-[20px] font-medium text-[var(--text)]">
              Sign in
            </h1>
            <p className="text-[13px] text-[var(--muted)]">
              Enter your email and password to continue
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)] px-3 py-2 text-[13px]"
            >
              {error}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-[var(--text-secondary)]">
              Email
            </span>
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="input-field w-full h-10 px-3 text-[14px]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-[var(--text-secondary)]">
              Password
            </span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="input-field w-full h-10 px-3 text-[14px]"
            />
          </label>

          <button
            type="submit"
            disabled={submitting || demoSubmitting}
            className="btn-primary w-full h-10 text-[14px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>

          <div className="relative flex items-center py-0.5">
            <div className="flex-1 border-t border-[var(--rule)]" />
            <span className="px-2.5 text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
              or explore instantly
            </span>
            <div className="flex-1 border-t border-[var(--rule)]" />
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => void handleDemoLogin()}
              disabled={submitting || demoSubmitting}
              className="btn-secondary w-full h-10 text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[17px] text-[var(--accent-ink)]">
                play_circle
              </span>
              {demoSubmitting ? "Preparing demo workspace…" : "Try Demo Account"}
            </button>
            <p className="text-center text-[11px] text-[var(--muted)]">
              Preloaded with sample STAR sessions — no signup required
            </p>
          </div>

          <p className="text-center text-[13px] text-[var(--muted)] pt-1">
            Don&apos;t have an account?{" "}
            <Link
              href="/signup"
              className="font-medium text-[var(--accent-ink)] hover:text-[var(--accent)]"
            >
              Create one
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}

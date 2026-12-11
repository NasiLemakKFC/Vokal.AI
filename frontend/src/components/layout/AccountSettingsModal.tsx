"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { AuthUser } from "@/hooks/useAuth";

interface AccountSettingsModalProps {
  isOpen: boolean;
  user: AuthUser;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
}

const DEMO_EMAIL = "demo@vokal.ai";

export default function AccountSettingsModal({
  isOpen,
  user,
  onClose,
  onUserUpdated,
}: AccountSettingsModalProps) {
  const [name, setName] = useState(user.name);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const isDemo = user.email.toLowerCase() === DEMO_EMAIL;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemo || submitting) return;
    setError(null);
    setSuccess(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError("Display name must be at least 2 characters.");
      return;
    }
    if ((currentPassword || newPassword) && newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/account", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          ...(currentPassword || newPassword
            ? { currentPassword, newPassword }
            : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        user?: AuthUser;
        passwordUpdated?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !data?.user) {
        setError(data?.error || "Could not update account.");
        return;
      }

      onUserUpdated(data.user);
      setCurrentPassword("");
      setNewPassword("");
      setSuccess(
        data.passwordUpdated
          ? "Profile and password updated."
          : "Profile updated."
      );
    } catch {
      setError("Network error while saving account settings.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        className="w-full max-w-[440px] rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border)] overflow-hidden"
        style={{ boxShadow: "var(--shadow-popover)" }}
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
          <div>
            <h2
              id="account-modal-title"
              className="text-[16px] font-medium text-[var(--text)]"
            >
              Account settings
            </h2>
            <p className="text-[12px] text-[var(--muted)] mt-0.5 truncate">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account settings"
            className="w-8 h-8 rounded-[var(--radius-control)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isDemo && (
            <div className="rounded-[var(--radius-control)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-3 py-2.5 text-[12px] text-[var(--pill-warning-ink)]">
              You are exploring with the shared Demo Account. Create a free personal account to save private sessions and manage credentials.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)] px-3 py-2 text-[12px]"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="rounded-[var(--radius-control)] border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)] px-3 py-2 text-[12px]"
            >
              {success}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              Display name
            </span>
            <input
              type="text"
              value={name}
              disabled={isDemo || submitting}
              onChange={(e) => setName(e.target.value)}
              className="input-field w-full h-9 px-3 text-[13px] disabled:opacity-60"
            />
          </label>

          <div className="border-t border-[var(--rule)] pt-4 space-y-3">
            <span className="text-[12px] font-medium text-[var(--muted)] block">
              Change password (optional)
            </span>
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                Current password
              </span>
              <input
                type="password"
                autoComplete="current-password"
                disabled={isDemo || submitting}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="input-field w-full h-9 px-3 text-[13px] disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                New password
              </span>
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                disabled={isDemo || submitting}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="input-field w-full h-9 px-3 text-[13px] disabled:opacity-60"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-3.5 text-[13px] font-medium cursor-pointer"
            >
              Close
            </button>
            {!isDemo && (
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary h-9 px-4 text-[13px] font-medium cursor-pointer disabled:opacity-60"
              >
                {submitting ? "Saving…" : "Save changes"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

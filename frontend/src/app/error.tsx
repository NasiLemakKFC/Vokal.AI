"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[var(--ground)] text-[var(--text)] flex items-center justify-center p-6">
      <div className="card max-w-[480px] w-full space-y-4">
        <div className="w-10 h-10 rounded-[var(--radius-control)] bg-[var(--pill-negative-bg)] border border-[var(--pill-negative-border)] flex items-center justify-center">
          <span className="material-symbols-outlined text-[20px] text-[var(--negative)]">
            error_outline
          </span>
        </div>
        <div className="space-y-1">
          <h1 className="text-[20px] font-medium text-[var(--text)]">
            Something went wrong
          </h1>
          <p className="text-[13px] text-[var(--muted)] leading-relaxed">
            {error?.message || "An unexpected error occurred while rendering this page."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={reset}
            className="btn-primary h-9 px-4 text-[13px] font-medium cursor-pointer"
          >
            Try again
          </button>
          <Link
            href="/"
            className="btn-secondary h-9 px-4 text-[13px] font-medium flex items-center"
          >
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}

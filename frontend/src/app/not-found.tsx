import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[var(--ground)] text-[var(--text)] flex items-center justify-center p-6">
      <div className="card max-w-[460px] w-full space-y-4">
        <span className="text-[12px] font-mono font-medium text-[var(--muted)]">
          404 · Page not found
        </span>
        <div className="space-y-1">
          <h1 className="text-[22px] font-medium text-[var(--text)]">
            This page does not exist
          </h1>
          <p className="text-[13px] text-[var(--muted)] leading-relaxed">
            The route you opened could not be found. Head back to your dashboard or start a new mock interview session.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link
            href="/"
            className="btn-primary h-9 px-4 text-[13px] font-medium flex items-center"
          >
            Go to Home
          </Link>
          <Link
            href="/interview"
            className="btn-secondary h-9 px-4 text-[13px] font-medium flex items-center"
          >
            Open Practice Room
          </Link>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/format";
import type { SpeechPauseEvent } from "@/lib/speechApi";

export interface AudioReplayCardProps {
  audioBlob: Blob;
  label?: string;
  durationSec?: number;
  pauseEvents?: SpeechPauseEvent[];
  compact?: boolean;
}

const SPEED_OPTIONS = [1, 1.25, 1.5] as const;

export default function AudioReplayCard({
  audioBlob,
  label = "Recorded audio",
  durationSec,
  pauseEvents = [],
  compact = false,
}: AudioReplayCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number>(
    durationSec && durationSec > 0 ? durationSec : 0
  );
  const [speedIdx, setSpeedIdx] = useState(0);

  const playbackRate = SPEED_OPTIONS[speedIdx];

  // Attach object URL directly to the <audio> element so Strict Mode cleanup is leak-free
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const url = URL.createObjectURL(audioBlob);
    el.src = url;
    el.load();

    return () => {
      el.pause();
      el.removeAttribute("src");
      el.load();
      URL.revokeObjectURL(url);
    };
  }, [audioBlob]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const effectiveDuration =
    Number.isFinite(mediaDuration) && mediaDuration > 0
      ? mediaDuration
      : durationSec && durationSec > 0
        ? durationSec
        : 0;

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        // Ignore autoplay rejection
      }
    } else {
      el.pause();
    }
  };

  const seekTo = async (sec: number, autoPlay = false) => {
    const el = audioRef.current;
    if (!el) return;
    const clamped =
      effectiveDuration > 0
        ? Math.max(0, Math.min(effectiveDuration, sec))
        : Math.max(0, sec);
    el.currentTime = clamped;
    setCurrentTime(clamped);
    if (autoPlay && el.paused) {
      try {
        await el.play();
      } catch {
        // Ignore
      }
    }
  };

  const handleCycleSpeed = () => {
    setSpeedIdx((prev) => (prev + 1) % SPEED_OPTIONS.length);
  };

  return (
    <div
      className={`rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] ${
        compact ? "px-3 py-2 space-y-2" : "px-3.5 py-3 space-y-2.5"
      }`}
    >
      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMediaDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
      />

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={isPlaying ? `Pause ${label}` : `Play ${label}`}
          className="w-8 h-8 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">
            {isPlaying ? "pause" : "play_arrow"}
          </span>
        </button>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-[var(--text)] truncate">
              {label}
            </span>
            <span className="font-mono tabular-nums text-[var(--muted)] shrink-0">
              {formatDuration(Math.floor(currentTime))} /{" "}
              {effectiveDuration > 0
                ? formatDuration(Math.round(effectiveDuration))
                : "—"}
            </span>
          </div>

          <div className="relative flex items-center h-4">
            <input
              type="range"
              aria-label={`Seek ${label}`}
              min={0}
              max={effectiveDuration > 0 ? effectiveDuration : 1}
              step={0.1}
              value={Math.min(
                currentTime,
                effectiveDuration > 0 ? effectiveDuration : 1
              )}
              onChange={(e) => void seekTo(Number(e.target.value), false)}
              className="w-full h-1.5 accent-[var(--accent)] cursor-pointer relative z-10"
            />
            {/* Pause event tick markers along the scrubber */}
            {effectiveDuration > 0 &&
              pauseEvents.map((p, idx) => {
                const pct = Math.min(
                  98,
                  Math.max(2, (p.atSec / effectiveDuration) * 100)
                );
                return (
                  <span
                    key={`${p.atSec}-${idx}`}
                    aria-hidden="true"
                    title={`Long pause (${p.lengthSec.toFixed(1)}s) at ${formatDuration(Math.round(p.atSec))}`}
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-1.5 h-3 rounded-full bg-[var(--warning-ink)] opacity-80"
                    style={{ left: `calc(${pct}% - 3px)` }}
                  />
                );
              })}
          </div>
        </div>

        <button
          type="button"
          onClick={handleCycleSpeed}
          title="Change playback speed"
          className="h-7 px-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] hover:bg-[var(--active)] text-[11px] font-mono font-medium text-[var(--text)] cursor-pointer shrink-0 transition-colors"
        >
          {playbackRate}×
        </button>
      </div>

      {pauseEvents.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] text-[var(--muted)] inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--warning-ink)]" />
            Jump to long pauses:
          </span>
          {pauseEvents.slice(0, 6).map((p, idx) => (
            <button
              key={`${p.atSec}-${idx}`}
              type="button"
              onClick={() => void seekTo(Math.max(0, p.atSec - 1.5), true)}
              title={`Play from 1.5s before the ${p.lengthSec.toFixed(1)}s pause after "${p.afterWord}"`}
              className="px-2 py-0.5 rounded-[var(--radius-pill)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)] text-[11px] font-mono tabular-nums hover:opacity-85 transition-opacity cursor-pointer"
            >
              {formatDuration(Math.round(p.atSec))} · {p.lengthSec.toFixed(1)}s
              {p.afterWord ? ` after "${p.afterWord}"` : ""}
            </button>
          ))}
        </div>
      )}

      {!compact && (
        <p className="text-[11px] text-[var(--subtle)]">
          Session playback runs locally in your browser — audio clips are not stored in the cloud.
        </p>
      )}
    </div>
  );
}

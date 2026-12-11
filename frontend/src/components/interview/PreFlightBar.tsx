"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SpeechHealthState =
  | { status: "checking" }
  | { status: "online"; model?: string; device?: string }
  | { status: "offline" };

export interface PreFlightBarProps {
  isVideoOn: boolean;
  isVisionReady: boolean;
  visionError: string | null;
  isMicOn: boolean;
  audioDeviceCount: number;
  selectedAudioId: string;
  micGain: number;
  noiseSuppression: boolean;
  speechHealth: SpeechHealthState;
  isRecording: boolean;
  onRecheckSpeech: () => void;
  onOpenDevices: () => void;
}

export default function PreFlightBar({
  isVideoOn,
  isVisionReady,
  visionError,
  isMicOn,
  audioDeviceCount,
  selectedAudioId,
  micGain,
  noiseSuppression,
  speechHealth,
  isRecording,
  onRecheckSpeech,
  onOpenDevices,
}: PreFlightBarProps) {
  const [isTestingMic, setIsTestingMic] = useState(false);
  const [testLevel, setTestLevel] = useState(0);
  const [soundConfirmed, setSoundConfirmed] = useState(false);
  const [micTestError, setMicTestError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanupMicTest = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (ctxRef.current && ctxRef.current.state !== "closed") {
      ctxRef.current.close().catch(() => {});
    }
    ctxRef.current = null;
  }, []);

  // Release mic test stream automatically on unmount or when actual recording starts
  useEffect(() => {
    if (isRecording) {
      cleanupMicTest();
    }
  }, [isRecording, cleanupMicTest]);

  useEffect(() => {
    return () => {
      cleanupMicTest();
    };
  }, [cleanupMicTest]);

  const effectiveTesting = isTestingMic && !isRecording;

  const handleToggleMicTest = async () => {
    if (isRecording) return;

    if (effectiveTesting) {
      cleanupMicTest();
      setIsTestingMic(false);
      setTestLevel(0);
      setMicTestError(null);
      return;
    }

    setMicTestError(null);
    setSoundConfirmed(false);
    setTestLevel(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: selectedAudioId ? { exact: selectedAudioId } : undefined,
          channelCount: 1,
          autoGainControl: true,
          echoCancellation: true,
          noiseSuppression,
        },
      });
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioContextClass();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      const source = ctx.createMediaStreamSource(stream);
      const gainNode = ctx.createGain();
      gainNode.gain.value = micGain;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(gainNode);
      gainNode.connect(analyser);

      streamRef.current = stream;
      ctxRef.current = ctx;

      const timeData = new Uint8Array(analyser.fftSize);
      timerRef.current = setInterval(() => {
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const n = (timeData[i] - 128) / 128;
          sumSq += n * n;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const scaled = Math.min(100, Math.round(Math.pow(rms * 4.2, 0.75) * 100));
        setTestLevel(scaled);
        if (scaled >= 14) {
          setSoundConfirmed(true);
        }
      }, 80);

      setIsTestingMic(true);
    } catch {
      cleanupMicTest();
      setIsTestingMic(false);
      setMicTestError("Could not access microphone — check browser permission.");
    }
  };

  const cameraDotClass = !isVideoOn
    ? "bg-[var(--control)]"
    : visionError
      ? "bg-[var(--negative)]"
      : isVisionReady
        ? "bg-[var(--positive)]"
        : "bg-[var(--warning-ink)]";

  const cameraLabel = !isVideoOn
    ? "Camera off"
    : visionError
      ? "Camera issue"
      : isVisionReady
        ? "Camera & Vision ready"
        : "Loading Vision AI…";

  const micDotClass = !isMicOn
    ? "bg-[var(--warning-ink)]"
    : audioDeviceCount === 0
      ? "bg-[var(--negative)]"
      : "bg-[var(--positive)]";

  const micLabel = !isMicOn
    ? "Mic muted"
    : audioDeviceCount === 0
      ? "No mic found"
      : soundConfirmed
        ? "Mic verified"
        : "Mic ready";

  const speechDotClass =
    speechHealth.status === "online"
      ? "bg-[var(--positive)]"
      : speechHealth.status === "checking"
        ? "bg-[var(--warning-ink)]"
        : "bg-[var(--negative)]";

  const speechLabel =
    speechHealth.status === "online"
      ? "Speech AI ready"
      : speechHealth.status === "checking"
        ? "Checking Speech AI…"
        : "Speech AI offline";

  return (
    <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[12px]">
          <span className="text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--muted)]">
            Pre-flight
          </span>

          {/* Camera + MediaPipe */}
          <span
            className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]"
            title={visionError || "100% client-side MediaPipe Face & Pose"}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${cameraDotClass}`} />
            {cameraLabel}
          </span>

          {/* Microphone */}
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className={`w-2 h-2 rounded-full shrink-0 ${micDotClass}`} />
            {micLabel}
          </span>

          {/* Speech Whisper backend */}
          <span
            className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]"
            title={
              speechHealth.status === "online" && speechHealth.model
                ? `Connected to ${speechHealth.model} (${speechHealth.device || "cpu"})`
                : speechHealth.status === "offline"
                  ? "FastAPI speech server unreachable — typed answers still work"
                  : "Pinging speech backend…"
            }
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${speechDotClass}`} />
            {speechLabel}
            {speechHealth.status === "offline" && (
              <button
                type="button"
                onClick={onRecheckSpeech}
                className="text-[11px] font-medium text-[var(--accent-ink)] hover:underline cursor-pointer ml-0.5"
              >
                Retry
              </button>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isRecording}
            onClick={() => void handleToggleMicTest()}
            className={`h-7 px-2.5 rounded-[var(--radius-control)] border text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-45 ${
              effectiveTesting
                ? "border-[var(--border-accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                : "border-[var(--control)] bg-[var(--raised)] hover:bg-[var(--active)] text-[var(--text)]"
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">
              {effectiveTesting ? "stop" : "mic"}
            </span>
            {effectiveTesting ? "Stop test" : "Test mic"}
          </button>

          <button
            type="button"
            disabled={isRecording}
            onClick={onOpenDevices}
            title="Choose microphone, camera, and audio boost"
            className="h-7 px-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)] text-[12px] text-[var(--muted)] hover:text-[var(--text)] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-45"
          >
            <span className="material-symbols-outlined text-[15px]">tune</span>
            <span className="hidden sm:inline">Devices</span>
          </button>
        </div>
      </div>

      {/* Live mic test meter row */}
      {effectiveTesting && (
        <div className="pt-2 border-t border-[var(--rule)] flex flex-wrap items-center gap-3">
          <span className="text-[12px] text-[var(--muted)] shrink-0">
            Speak a test sentence:
          </span>
          <div className="flex-1 min-w-[140px] h-2 rounded-full bg-[var(--ring-track)] overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${Math.max(4, testLevel)}%`,
                backgroundColor:
                  testLevel >= 14 ? "var(--positive)" : "var(--accent)",
              }}
            />
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[var(--muted)] w-9 text-right shrink-0">
            {testLevel}%
          </span>
          {soundConfirmed ? (
            <span className="pill-positive text-[11px] py-0.5">
              Audio detected
            </span>
          ) : (
            <span className="text-[11px] text-[var(--subtle)]">
              Listening…
            </span>
          )}
        </div>
      )}

      {micTestError && (
        <p role="alert" className="text-[12px] text-[var(--negative)]">
          {micTestError}
        </p>
      )}
    </div>
  );
}

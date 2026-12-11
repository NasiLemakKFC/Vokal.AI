"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import WebcamFeed, { type WebcamFeedHandle } from "@/components/interview/WebcamFeed";
import VisualNudge from "@/components/interview/VisualNudge";
import type { VisionBootStage } from "@/hooks/useVisionCoach";
import { playNudgeChime } from "@/lib/vision/nudgeSound";
import {
  DEFAULT_VISION_CONFIG,
  type VisionDebugMetrics,
  type VisionNudgeCue,
} from "@/lib/vision/visionCoach";

export interface CandidateMetrics {
  wpm: number;
  eyeContact: number;
  postureAlert: string | null;
  fillerCount: number;
}

interface CandidateVideoFeedProps {
  metrics: CandidateMetrics;
  isSessionActive: boolean;
  className?: string;
  selectedVideoId?: string;
  isVideoOn?: boolean;
  onDevicesDiscovered?: (activeVideoDeviceId?: string) => void;
  /** Module 4 structured eye-contact nudge cue (sticky + resolved state). */
  eyeNudgeCue?: VisionNudgeCue | null;
  /** Module 4 structured posture nudge cue (sticky + resolved state). */
  postureNudgeCue?: VisionNudgeCue | null;
  /** Module 4 live debug telemetry (FPS, tilt, neck ratio, yaw, pitch, gaze). */
  visionDebug?: VisionDebugMetrics | null;
  /** True once MediaPipe FaceLandmarker & PoseLandmarker have loaded. */
  isVisionReady?: boolean;
  /** Progressive vision boot stage for smooth non-blocking load feedback. */
  visionBootStage?: VisionBootStage;
  /** True during 1.5s guided calibration capture. */
  isCalibrating?: boolean;
  /** True once eye gaze & posture baseline has been captured. */
  isCalibrated?: boolean;
  /** 0..1 progress while capturing the 1.5s calibration baseline. */
  calibrationProgress?: number;
  /** True briefly right after calibration completes to show confirmation notice. */
  calibrationCapturedNotice?: boolean;
  /** Monotonic counter incremented every time a calibration capture completes. */
  calibrationVersion?: number;
  /** Optional guidance hint during calibration capture. */
  calibrationHint?: string | null;
  /** Optional error message if MediaPipe vision failed to load. */
  visionError?: string | null;
  /** Toggle minimal eye & body structure wireframe overlay. */
  showOverlay?: boolean;
  onToggleOverlay?: () => void;
  /** Active nudge debounce delay in seconds (1.5s / 3s / 5s). */
  nudgeDelaySec?: number;
  onCycleNudgeDelay?: () => void;
  /** Toggle soft Web Audio earphone chimes on nudges. */
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  /** Starts guided 1.5s calibration capture. */
  onStartCalibration?: () => void;
  /** Cancels an active 1.5s calibration capture. */
  onCancelCalibration?: () => void;
  /** Legacy instant baseline fallback. */
  onCalibratePosture?: () => boolean;
  /** When false, vision tracking & nudges stay paused during preview (auto-resumes on Start answering). */
  trackInPreview?: boolean;
  onToggleTrackInPreview?: () => void;
}

/**
 * Webcam + Module 4 cues (eye contact, posture nudge, wireframe overlay, calibration & debug HUD).
 * Speech figures (Module 5) are shown below the video by the page, not on it.
 */
const CandidateVideoFeed = forwardRef<WebcamFeedHandle, CandidateVideoFeedProps>(
  function CandidateVideoFeed(
    {
      metrics,
      isSessionActive,
      className = "",
      selectedVideoId,
      isVideoOn = true,
      onDevicesDiscovered,
      eyeNudgeCue = null,
      postureNudgeCue = null,
      visionDebug = null,
      isVisionReady = false,
      visionBootStage = "idle",
      isCalibrating = false,
      isCalibrated = false,
      calibrationProgress = 0,
      calibrationCapturedNotice = false,
      calibrationVersion = 0,
      calibrationHint = null,
      visionError = null,
      showOverlay = true,
      onToggleOverlay,
      nudgeDelaySec = DEFAULT_VISION_CONFIG.nudgeDelaySec,
      onCycleNudgeDelay,
      soundEnabled = true,
      onToggleSound,
      onStartCalibration,
      onCancelCalibration,
      onCalibratePosture,
      trackInPreview = true,
      onToggleTrackInPreview,
    },
    ref
  ) {
    const [showDebug, setShowDebug] = useState(false);
    const [showCalibrationPrompt, setShowCalibrationPrompt] = useState(false);
    const [hasDismissedInitialPrompt, setHasDismissedInitialPrompt] =
      useState(false);
    const lastPlayedCalibrationVersionRef = useRef(calibrationVersion);

    const isPreviewPaused = !isSessionActive && !trackInPreview;
    const eyeOk = metrics.eyeContact >= 70;

    // Show the guided calibration prompt automatically once vision is ready and not yet calibrated
    useEffect(() => {
      if (
        isVideoOn &&
        isVisionReady &&
        !isPreviewPaused &&
        !isSessionActive &&
        !isCalibrated &&
        !isCalibrating &&
        !hasDismissedInitialPrompt &&
        Boolean(onStartCalibration)
      ) {
        setShowCalibrationPrompt(true);
      }
    }, [
      isVideoOn,
      isVisionReady,
      isPreviewPaused,
      isSessionActive,
      isCalibrated,
      isCalibrating,
      hasDismissedInitialPrompt,
      onStartCalibration,
    ]);

    // Auto-dismiss prompt if user starts recording or pauses preview
    useEffect(() => {
      if (isSessionActive || isPreviewPaused || !isVideoOn) {
        setShowCalibrationPrompt(false);
      }
    }, [isSessionActive, isPreviewPaused, isVideoOn]);

    // Play a soft confirmation chime once when a 1.5s calibration finishes
    useEffect(() => {
      if (calibrationVersion > lastPlayedCalibrationVersionRef.current) {
        lastPlayedCalibrationVersionRef.current = calibrationVersion;
        if (soundEnabled) {
          playNudgeChime("resolved");
        }
      }
    }, [calibrationVersion, soundEnabled]);

    const handleOpenCalibrationPrompt = () => {
      if (onStartCalibration) {
        setShowCalibrationPrompt(true);
      } else {
        onCalibratePosture?.();
      }
    };

    const handleConfirmCalibration = () => {
      setShowCalibrationPrompt(false);
      setHasDismissedInitialPrompt(true);
      onStartCalibration?.();
    };

    const handleDismissCalibrationPrompt = () => {
      setShowCalibrationPrompt(false);
      setHasDismissedInitialPrompt(true);
    };

    const handleCancelCapturing = () => {
      onCancelCalibration?.();
    };

    const isCalibrationUiActive =
      showCalibrationPrompt || isCalibrating || calibrationCapturedNotice;

    const formatSigned = (value: number | null, digits = 2): string => {
      if (value === null) return "N/A";
      const prefix = value >= 0 ? "+" : "";
      return `${prefix}${value.toFixed(digits)}`;
    };

    return (
      <div
        className={`relative w-full aspect-video rounded-[var(--radius-card)] overflow-hidden bg-zinc-950 border transition-colors duration-200 ${
          isSessionActive ? "border-[var(--accent)]" : "border-[var(--border)]"
        } ${className}`}
      >
        <WebcamFeed
          ref={ref}
          deviceId={selectedVideoId}
          isVideoOn={isVideoOn}
          showDebugOverlay={showOverlay && !isPreviewPaused}
          onDevicesDiscovered={onDevicesDiscovered}
          className="absolute inset-0 w-full h-full rounded-none border-0"
        />

        {/* Top-center camera-anchored visual nudges (hidden during calibration flow) */}
        {isVideoOn && !isPreviewPaused && !isCalibrationUiActive && (
          <VisualNudge
            eyeCue={eyeNudgeCue}
            postureCue={postureNudgeCue}
            soundEnabled={soundEnabled}
          />
        )}

        {/* Guided Calibration Flow: Prompt -> 1.5s Capture -> Captured Notice */}
        {isVideoOn && !isPreviewPaused && (
          <>
            {/* Camera lens anchor dot during prompt or 1.5s capture */}
            <AnimatePresence>
              {(showCalibrationPrompt || isCalibrating) && (
                <motion.div
                  key="calibration-lens-anchor"
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.18 }}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                      isCalibrating
                        ? "bg-emerald-400 animate-pulse"
                        : "bg-[var(--accent)]"
                    }`}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <div className="absolute top-6 left-1/2 -translate-x-1/2 z-30 w-[min(92%,360px)] pointer-events-none">
              <AnimatePresence mode="wait">
                {showCalibrationPrompt && !isCalibrating && (
                  <motion.div
                    key="calibration-prompt"
                    role="dialog"
                    aria-label="Calibrate eye gaze and posture"
                    initial={{ opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.2 }}
                    className="pointer-events-auto rounded-[10px] bg-zinc-950/92 backdrop-blur-md border border-white/20 p-3.5 text-white shadow-xl"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] bg-white/10 text-white">
                        <span className="material-symbols-outlined text-[18px]">
                          center_focus_strong
                        </span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold leading-snug text-white">
                          Calibrate your idle position
                        </p>
                        <p className="mt-1 text-[12px] leading-relaxed text-white/80">
                          Sit upright and look straight at the camera lens, then
                          click Okay. We&apos;ll capture your baseline in 1.5s.
                        </p>
                        <div className="mt-3 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={handleDismissCalibrationPrompt}
                            className="h-7 px-2.5 rounded-[6px] bg-white/10 hover:bg-white/15 text-white/85 text-[12px] font-medium cursor-pointer transition-colors"
                          >
                            {isCalibrated ? "Cancel" : "Skip"}
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmCalibration}
                            className="h-7 px-3 rounded-[6px] bg-[var(--accent)] text-[var(--accent-fg)] text-[12px] font-medium flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-90"
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              check
                            </span>
                            Okay, calibrate
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {isCalibrating && (
                  <motion.div
                    key="calibration-capturing"
                    role="status"
                    aria-live="polite"
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    className="pointer-events-auto rounded-[10px] bg-zinc-950/92 backdrop-blur-md border border-amber-400/50 px-3.5 py-2.5 text-white shadow-xl"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-2 w-2 rounded-full bg-amber-300 animate-pulse shrink-0" />
                        <span className="text-[13px] font-semibold truncate">
                          Capturing idle position…
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] tabular-nums text-amber-200">
                          {Math.round(calibrationProgress * 100)}%
                        </span>
                        {onCancelCalibration && (
                          <button
                            type="button"
                            onClick={handleCancelCapturing}
                            className="text-[11px] text-white/65 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-[12px] text-white/80 leading-snug">
                      {calibrationHint ??
                        "Hold upright and keep looking straight at the camera lens"}
                    </p>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-[width] duration-100 ease-out"
                        style={{
                          width: `${Math.max(6, Math.round(calibrationProgress * 100))}%`,
                        }}
                      />
                    </div>
                  </motion.div>
                )}

                {!isCalibrating && calibrationCapturedNotice && (
                  <motion.div
                    key="calibration-captured"
                    role="status"
                    aria-live="polite"
                    initial={{ opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.2 }}
                    className="pointer-events-none rounded-[10px] bg-zinc-950/92 backdrop-blur-md border border-emerald-400/70 px-3.5 py-2.5 text-white shadow-xl flex items-center gap-2.5"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-emerald-400/20 text-emerald-300">
                      <span className="material-symbols-outlined text-[18px]">
                        check_circle
                      </span>
                    </span>
                    <div className="flex flex-col leading-tight">
                      <span className="text-[13px] font-semibold">
                        Idle position captured
                      </span>
                      <span className="text-[12px] text-white/80">
                        Eye gaze &amp; upright posture baseline saved
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        )}

        {/* Top-right: Eye contact score (or Vision loading / paused status) */}
        {isVideoOn && (
          <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
            {visionError && (
              <div className="h-7 px-2.5 rounded-[6px] bg-black/80 text-[#f28588] text-[12px] flex items-center gap-1.5 border border-white/15">
                Vision error
              </div>
            )}
            {isPreviewPaused ? (
              <div className="h-7 px-2.5 rounded-[6px] bg-black/75 text-white/85 text-[12px] flex items-center gap-1.5 border border-white/15">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                Tracker paused
              </div>
            ) : (
              <>
                {!isVisionReady && !visionError && (
                  <div className="h-7 px-2.5 rounded-[6px] bg-black/75 border border-white/15 text-white/95 text-[12px] flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                    <span className="tabular-nums">
                      {visionBootStage === "waiting_camera"
                        ? "Syncing camera…"
                        : visionBootStage === "loading_wasm"
                          ? "Starting vision engine…"
                          : visionBootStage === "loading_face"
                            ? "Loading eye model (1/2)…"
                            : visionBootStage === "loading_pose"
                              ? "Loading posture model (2/2)…"
                              : "Loading vision…"}
                    </span>
                    <span className="w-8 h-1 rounded-full bg-white/15 overflow-hidden shrink-0">
                      <span
                        className="block h-full bg-[#4cc38a] transition-[width] duration-200 ease-out"
                        style={{
                          width:
                            visionBootStage === "waiting_camera"
                              ? "20%"
                              : visionBootStage === "loading_wasm"
                                ? "40%"
                                : visionBootStage === "loading_face"
                                  ? "65%"
                                  : visionBootStage === "loading_pose"
                                    ? "90%"
                                    : "30%",
                        }}
                      />
                    </span>
                  </div>
                )}
                {isVisionReady && (
                  <div className="h-7 px-2.5 rounded-[6px] bg-black/75 border border-white/15 text-white text-[12px] flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        eyeOk ? "bg-[#4cc38a]" : "bg-[#e5484d]"
                      }`}
                    />
                    <span>Eye contact</span>
                    <span className="font-mono font-medium tabular-nums">
                      {metrics.eyeContact}%
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Bottom-left: Optional Module 4 Debug HUD */}
        {isVideoOn && !isPreviewPaused && showDebug && visionDebug && (
          <div className="absolute bottom-3 left-3 z-20 rounded-[6px] bg-black/85 border border-white/15 px-3 py-2 text-[11px] font-mono text-zinc-200 leading-snug space-y-0.5 tabular-nums">
            <div>
              FPS: {visionDebug.fps.toFixed(1)} | Blink:{" "}
              {visionDebug.isBlinking ? "Yes" : "No"} | Cal:{" "}
              {isCalibrating
                ? "Capturing"
                : visionDebug.isCalibrated
                  ? "Ready"
                  : "Uncal"}
            </div>
            <div>
              Tilt: {visionDebug.tiltAngle.toFixed(1)}° (Max{" "}
              {DEFAULT_VISION_CONFIG.shoulderTiltDeg}°)
            </div>
            <div>
              Neck:{" "}
              {visionDebug.neckRatio !== null
                ? visionDebug.neckRatio.toFixed(2)
                : "N/A"}{" "}
              | Base:{" "}
              {visionDebug.baselineNeckRatio !== null
                ? visionDebug.baselineNeckRatio.toFixed(2)
                : "N/A"}
            </div>
            <div>
              Nose Y:{" "}
              {visionDebug.noseYNorm !== null
                ? visionDebug.noseYNorm.toFixed(2)
                : "N/A"}{" "}
              | Base:{" "}
              {visionDebug.baselineNoseY !== null
                ? visionDebug.baselineNoseY.toFixed(2)
                : "N/A"}{" "}
              | ShW:{" "}
              {visionDebug.shoulderWidthRatio !== null
                ? visionDebug.shoulderWidthRatio.toFixed(2)
                : "N/A"}
            </div>
            <div>
              Yaw: {visionDebug.yawRatio.toFixed(2)} (Max{" "}
              {DEFAULT_VISION_CONFIG.yawThreshold}) | Pitch:{" "}
              {visionDebug.pitchRatio.toFixed(2)}
              {visionDebug.baselinePitchRatio !== null
                ? ` (Base ${visionDebug.baselinePitchRatio.toFixed(2)}, ΔU ${formatSigned(visionDebug.pitchUpDelta)})`
                : ""}
            </div>
            <div>
              Gaze H: {visionDebug.gazeHorizontal.toFixed(2)} | D:{" "}
              {visionDebug.gazeDown.toFixed(2)} | U:{" "}
              {visionDebug.gazeUp.toFixed(2)}
            </div>
            <div>
              Rel GazeY: {formatSigned(visionDebug.rawGazeY)} | Base:{" "}
              {formatSigned(visionDebug.baselineGazeY)} | Up:{" "}
              {formatSigned(visionDebug.gazeUpDelta)} (Max{" "}
              {DEFAULT_VISION_CONFIG.gazeUpDeltaThreshold.toFixed(2)})
            </div>
            <div>
              Iris Y:{" "}
              {visionDebug.irisYRatio !== null
                ? visionDebug.irisYRatio.toFixed(2)
                : "N/A"}{" "}
              | Base:{" "}
              {visionDebug.baselineIrisY !== null
                ? visionDebug.baselineIrisY.toFixed(2)
                : "N/A"}{" "}
              | Up: {formatSigned(visionDebug.irisUpDelta)} (Comb{" "}
              {DEFAULT_VISION_CONFIG.irisUpDeltaThreshold.toFixed(2)})
            </div>
          </div>
        )}

        {/* Bottom-right: Calibrate, Lines, Delay, Chime, HUD & Preview */}
        {isVideoOn && (isVisionReady || onToggleTrackInPreview) && (
          <div className="absolute bottom-3 right-3 z-20 flex flex-wrap justify-end max-w-[calc(100%-24px)] items-center gap-1.5">
            {isVisionReady &&
              !isPreviewPaused &&
              (onStartCalibration || onCalibratePosture) && (
                <button
                  type="button"
                  onClick={handleOpenCalibrationPrompt}
                  disabled={isCalibrating}
                  title="Calibrate your upright posture and camera-lens eye gaze baseline"
                  className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium border flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60 ${
                    calibrationCapturedNotice
                      ? "bg-emerald-600 text-white border-emerald-400"
                      : isCalibrated
                        ? "bg-black/75 hover:bg-black/90 text-white border-white/15"
                        : "bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {calibrationCapturedNotice
                      ? "check_circle"
                      : "center_focus_strong"}
                  </span>
                  {isCalibrating
                    ? "Calibrating…"
                    : calibrationCapturedNotice
                      ? "Captured"
                      : isCalibrated
                        ? "Recalibrate"
                        : "Calibrate"}
                </button>
              )}
            {isVisionReady && onToggleOverlay && (
              <button
                type="button"
                onClick={onToggleOverlay}
                title="Toggle eye & body tracking wireframe lines"
                className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
                  showOverlay
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]"
                    : "bg-black/75 hover:bg-black/90 text-white border-white/15"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  polyline
                </span>
                Lines
              </button>
            )}
            {isVisionReady && onCycleNudgeDelay && (
              <div className="relative group">
                <button
                  type="button"
                  onClick={onCycleNudgeDelay}
                  aria-label="Nudge delay grace period"
                  className="h-7 px-2.5 rounded-[6px] bg-black/75 hover:bg-black/90 text-white text-[12px] font-medium border border-white/15 flex items-center gap-1 cursor-pointer transition-colors font-mono tabular-nums"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    timer
                  </span>
                  {nudgeDelaySec}s
                  <span className="material-symbols-outlined text-[14px] opacity-75">
                    info
                  </span>
                </button>
                <div
                  role="tooltip"
                  className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 w-60 rounded-[8px] bg-zinc-950/95 border border-white/15 p-3 text-left shadow-lg z-40"
                >
                  <p className="text-[12px] font-medium text-white">
                    Nudge delay (grace period)
                  </p>
                  <p className="text-[12px] text-white/75 mt-1 leading-snug">
                    How long you must look away or slouch before an alert triggers
                  </p>
                  <p className="text-[11px] text-white/60 mt-1.5">
                    1.5s Strict · 3s Balanced · 5s Relaxed (click to switch)
                  </p>
                </div>
              </div>
            )}
            {isVisionReady && onToggleSound && (
              <button
                type="button"
                onClick={onToggleSound}
                title={
                  soundEnabled
                    ? "Mute earphone nudge chime"
                    : "Enable earphone nudge chime"
                }
                className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
                  soundEnabled
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]"
                    : "bg-black/75 hover:bg-black/90 text-white border-white/15"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {soundEnabled ? "volume_up" : "volume_off"}
                </span>
                Chime
              </button>
            )}
            {isVisionReady && (
              <button
                type="button"
                onClick={() => setShowDebug((v) => !v)}
                title="Toggle vision telemetry HUD"
                className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
                  showDebug
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]"
                    : "bg-black/75 hover:bg-black/90 text-white border-white/15"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  tune
                </span>
                HUD
              </button>
            )}
            {onToggleTrackInPreview && (
              <div className="relative group">
                <button
                  type="button"
                  onClick={onToggleTrackInPreview}
                  aria-pressed={trackInPreview}
                  aria-label={
                    trackInPreview
                      ? "Turn off vision tracker during preview"
                      : "Turn on vision tracker during preview"
                  }
                  className={`h-7 px-2.5 rounded-[6px] text-[12px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
                    trackInPreview
                      ? "bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]"
                      : "bg-black/75 hover:bg-black/90 text-white border-white/15"
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {trackInPreview ? "visibility" : "visibility_off"}
                  </span>
                  {trackInPreview ? "Preview" : "Preview Off"}
                </button>
                <div
                  role="tooltip"
                  className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 w-60 rounded-[8px] bg-zinc-950/95 border border-white/15 p-3 text-left shadow-lg z-40"
                >
                  <p className="text-[12px] font-medium text-white">
                    {trackInPreview
                      ? "Preview tracking (on)"
                      : "Preview tracking (off)"}
                  </p>
                  <p className="text-[12px] text-white/75 mt-1 leading-snug">
                    Turn off to pause eye and posture alerts while reading or pasting a job description
                  </p>
                  <p className="text-[11px] text-white/60 mt-1.5">
                    {isSessionActive
                      ? "Active now — always runs while answering"
                      : "Resumes automatically when you start answering"}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

export default CandidateVideoFeed;

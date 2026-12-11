/**
 * =============================================================================
 * visionCoach.ts — Module 4: Real-Time Eye Contact & Posture Analysis
 * =============================================================================
 *
 * TypeScript port & upgrade of Nabil's `InterviewBehaviorAnalyzer` (vision_coach.py)
 * for client-side browser execution via MediaPipe FaceLandmarker + PoseLandmarker.
 *
 * HOW TO EDIT / TUNE IN THE FUTURE:
 *   All detection thresholds live in `DEFAULT_VISION_CONFIG` below.
 *   - Increase `shoulderTiltDeg` if posture nudges trigger too easily.
 *   - Adjust `slouchDropRatio` (0.18 = 18% neck drop from calibrated upright pose).
 *   - Adjust `leanInWidthRatio` (1.28 = 28% wider shoulders than calibrated pose).
 *   - Adjust `yawThreshold` / `pitchLow` / `pitchHigh` for head orientation.
 *   - Adjust `gazeHorizontalThreshold` / `gazeDownThreshold` / `gazeUpThreshold`
 *     for iris/blendshape eye gaze sensitivity.
 *   - Adjust `nudgeDelaySec` to change how long bad posture/gaze must persist
 *     before a visual nudge appears.
 * =============================================================================
 */

import type { Category, NormalizedLandmark } from "@mediapipe/tasks-vision";

// ─── Editable Thresholds ─────────────────────────────────────────────────────
export interface VisionCoachConfig {
  /** Seconds of continuous bad posture/gaze before showing a nudge. */
  nudgeDelaySec: number;
  /** Maximum side-to-side shoulder tilt in degrees before nudging. */
  shoulderTiltDeg: number;
  /** Fractional drop in neck ratio from upright baseline to count as slouching. */
  slouchDropRatio: number;
  /** Shoulder width multiplier vs. baseline to detect leaning too close. */
  leanInWidthRatio: number;
  /** Shoulder width multiplier vs. baseline to detect reclining too far back. */
  leanBackWidthRatio: number;
  /** Max normalized nose Y (0 = top, 1 = bottom) before flagging sitting too low in frame. */
  maxNoseY: number;
  /** Max downward nose drop (fraction of frame height) from calibrated upright baseline. */
  maxNoseDropNorm: number;
  /** Max normalized shoulder Y before treating shoulders as dropped out of frame. */
  maxShoulderY: number;
  /** Max horizontal head turn ratio (0 = straight ahead). */
  yawThreshold: number;
  /** Min vertical nose-to-eye pitch ratio fallback when uncalibrated (below = looking up). */
  pitchLow: number;
  /** Max vertical nose-to-eye pitch ratio (above = looking down). */
  pitchHigh: number;
  /** Relative upward head-pitch drop from calibrated baseline to flag looking up. */
  pitchUpDeltaThreshold: number;
  /** Slight upward head-pitch drop used with moderate relative upward gaze. */
  pitchUpCombinedDeltaThreshold: number;
  /** Blendshape threshold for sideways eye glance (0–1). */
  gazeHorizontalThreshold: number;
  /** Blendshape threshold for looking down with eyes (0–1). */
  gazeDownThreshold: number;
  /** Blendshape threshold for looking up with eyes (0–1, absolute fallback). */
  gazeUpThreshold: number;
  /** Calibrated upward shift in vertical gaze (baselineGazeY - gazeY) to flag looking above camera. */
  gazeUpDeltaThreshold: number;
  /** Moderate upward shift in vertical gaze when confirmed by iris or head pitch. */
  gazeUpCombinedDeltaThreshold: number;
  /** Calibrated upward shift in vertical iris-to-eyelid ratio to confirm looking up. */
  irisUpDeltaThreshold: number;
  /** Iris landmark offset fallback threshold when blendshapes are unavailable. */
  irisOffsetThreshold: number;
  /** Both eyes above this blink score counts as a blink (ignored for penalties). */
  blinkThreshold: number;
  /** Minimum landmark visibility score (0–1) required for shoulder landmarks. */
  minVisibility: number;
  /** Rolling window length (ms) for responsive live Eye Contact % and Posture %. */
  rollingWindowMs: number;
  /** Duration (ms) to collect steady frames during calibration capture. */
  autoCalibrateDurationMs: number;
  /** When true, silently auto-calibrates on start; when false, waits for guided calibration. */
  autoCalibrateOnStart: boolean;
  /** Duration (ms) to show the "Idle position captured" confirmation notice. */
  calibrationCapturedDisplayMs: number;
  /** Minimum time (ms) an active nudge stays visible so it cannot vanish mid-read. */
  nudgeMinHoldMs: number;
  /** Duration (ms) to show the green "Fixed!" confirmation after correcting. */
  nudgeResolvedDisplayMs: number;
  /** Grace period (ms) at recording start so reading the prompt doesn't penalize eye contact. */
  sessionStartGraceMs: number;
  /** Bucket interval (seconds) for presence timeline snapshots in Module 6 reports. */
  timelineBucketSec: number;
}

export const DEFAULT_VISION_CONFIG: VisionCoachConfig = {
  nudgeDelaySec: 3.0,
  shoulderTiltDeg: 7.0,
  slouchDropRatio: 0.13,
  leanInWidthRatio: 1.28,
  leanBackWidthRatio: 0.80,
  maxNoseY: 0.60,
  maxNoseDropNorm: 0.09,
  maxShoulderY: 0.96,
  yawThreshold: 0.26,
  pitchLow: 0.20,
  pitchHigh: 0.62,
  pitchUpDeltaThreshold: 0.085,
  pitchUpCombinedDeltaThreshold: 0.04,
  gazeHorizontalThreshold: 0.48,
  gazeDownThreshold: 0.52,
  gazeUpThreshold: 0.40,
  gazeUpDeltaThreshold: 0.18,
  gazeUpCombinedDeltaThreshold: 0.12,
  irisUpDeltaThreshold: 0.06,
  irisOffsetThreshold: 0.18,
  blinkThreshold: 0.45,
  minVisibility: 0.5,
  rollingWindowMs: 6000,
  autoCalibrateDurationMs: 1500,
  autoCalibrateOnStart: false,
  calibrationCapturedDisplayMs: 2800,
  nudgeMinHoldMs: 800,
  nudgeResolvedDisplayMs: 1300,
  sessionStartGraceMs: 3000,
  timelineBucketSec: 5,
};

// ─── MediaPipe Landmark Indices ──────────────────────────────────────────────
const POSE_LANDMARK = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
} as const;

const FACE_LANDMARK = {
  NOSE_TIP: 1,
  LEFT_EYE_OUTER: 33,
  LEFT_EYE_INNER: 133,
  LEFT_EYE_LOWER: 145,
  CHIN: 152,
  LEFT_EYE_UPPER: 159,
  RIGHT_EYE_OUTER: 263,
  RIGHT_EYE_INNER: 362,
  RIGHT_EYE_LOWER: 374,
  RIGHT_EYE_UPPER: 386,
  LEFT_IRIS: 468,
  RIGHT_IRIS: 473,
} as const;

// ─── Output Types ────────────────────────────────────────────────────────────
export interface VisionDebugMetrics {
  fps: number;
  tiltAngle: number;
  neckRatio: number | null;
  baselineNeckRatio: number | null;
  shoulderWidthRatio: number | null;
  noseYNorm: number | null;
  baselineNoseY: number | null;
  yawRatio: number;
  pitchRatio: number;
  baselinePitchRatio: number | null;
  pitchUpDelta: number | null;
  gazeHorizontal: number;
  gazeDown: number;
  gazeUp: number;
  rawGazeY: number;
  baselineGazeY: number | null;
  gazeUpDelta: number | null;
  irisYRatio: number | null;
  baselineIrisY: number | null;
  irisUpDelta: number | null;
  isCalibrated: boolean;
  isBlinking: boolean;
}

export interface VisionTimelineBucket {
  sec: number;
  eyeContact: number;
  posture: number;
}

export interface VisionSessionSummary {
  postureScore: number;
  eyeContactScore: number;
  postureNudges: number;
  eyeNudges: number;
  totalFrames: number;
  timeline?: VisionTimelineBucket[];
}

export type VisionNudgeKind = "eye" | "posture";
export type VisionNudgePhase = "active" | "resolved";
export type VisionNudgeCode =
  | "eye_yaw"
  | "eye_gaze_side"
  | "eye_down"
  | "eye_up"
  | "face_missing"
  | "posture_tilt"
  | "posture_slouch"
  | "posture_low"
  | "posture_back"
  | "posture_shoulders_hidden"
  | "posture_close";

export interface VisionNudgeCue {
  /** Monotonic ID per nudge lifecycle (used to fire chimes once on onset). */
  id: number;
  kind: VisionNudgeKind;
  code: VisionNudgeCode;
  phase: VisionNudgePhase;
  /** Short 2–3 word action command readable in 0.3s (e.g. "Look at camera"). */
  action: string;
  /** Brief reason/context subtitle (e.g. "Eyes drifted to the side"). */
  detail: string;
}

export interface VisionCoachFrameResult {
  postureOk: boolean;
  eyeContactOk: boolean;
  postureNudge: string | null;
  eyeNudge: string | null;
  eyeNudgeCue: VisionNudgeCue | null;
  postureNudgeCue: VisionNudgeCue | null;
  /** Responsive live Eye Contact % (rolling window). */
  eyeContactScore: number;
  /** Responsive live Posture % (rolling window). */
  postureScore: number;
  liveEyeContactScore: number;
  livePostureScore: number;
  isCalibrating: boolean;
  /** True once at least one eye/posture baseline has been captured. */
  isCalibrated: boolean;
  /** 0..1 progress while capturing the 1.5s calibration baseline. */
  calibrationProgress: number;
  /** True briefly right after calibration finishes to show confirmation notice. */
  calibrationCapturedNotice: boolean;
  /** Monotonic counter incremented every time a calibration capture completes. */
  calibrationVersion: number;
  /** Guidance hint shown during 1.5s capture if face isn't steady/visible yet. */
  calibrationHint: string | null;
  isBlinking: boolean;
  /** Signed horizontal eye gaze (-1 = viewer left, +1 = viewer right). */
  gazeX: number;
  /** Signed vertical eye gaze (-1 = up, +1 = down), zeroed around calibrated baseline when available. */
  gazeY: number;
  baselineNeckRatio: number | null;
  baselineShoulderWidth: number | null;
  baselinePitchRatio: number | null;
  baselineGazeY: number | null;
  baselineIrisY: number | null;
  debug: VisionDebugMetrics;
  summary: VisionSessionSummary;
}

interface NudgeIssue {
  code: VisionNudgeCode;
  action: string;
  detail: string;
}

interface NudgeBannerState {
  activeCue: VisionNudgeCue | null;
  shownAtMs: number;
  resolvedCue: VisionNudgeCue | null;
  resolvedUntilMs: number;
}

interface PostureCheckResult {
  ok: boolean;
  issue: NudgeIssue | null;
  tiltAngle: number;
  neckRatio: number | null;
  shoulderWidthRatio: number | null;
  noseYNorm: number | null;
}

interface EyeCheckResult {
  ok: boolean;
  issue: NudgeIssue | null;
  yawRatio: number;
  pitchRatio: number;
  pitchUpDelta: number | null;
  gazeHorizontal: number;
  gazeDown: number;
  gazeUp: number;
  rawGazeY: number;
  gazeUpDelta: number | null;
  irisYRatio: number | null;
  irisUpDelta: number | null;
  gazeX: number;
  gazeY: number;
  isBlinking: boolean;
}

function getBlendshapeScore(
  categories: Category[] | null,
  name: string
): number {
  if (!categories || categories.length === 0) return 0;
  const match = categories.find((c) => c.categoryName === name);
  return match ? match.score : 0;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Stateful frame-by-frame analyzer for Module 4 (Eye Contact & Posture).
 * Combines Nabil's geometry + 3-second debounce timers with blendshape/iris
 * gaze tracking, blink filtering, 1.5s auto-calibration, and rolling live scores.
 */
export class VisionCoachAnalyzer {
  public config: VisionCoachConfig;

  // Calibration & debounce timers (in milliseconds)
  private baselineNeckRatio: number | null = null;
  private baselineShoulderWidth: number | null = null;
  private baselineNoseY: number | null = null;
  private baselinePitchRatio: number | null = null;
  private baselineGazeY: number | null = null;
  private baselineIrisY: number | null = null;
  private latestNeckRatio: number | null = null;
  private latestShoulderWidthRatio: number | null = null;
  private latestNoseYNorm: number | null = null;
  private latestPitchRatio: number | null = null;
  private latestGazeY: number | null = null;
  private latestIrisY: number | null = null;
  private isGuidedCapturing = false;
  private calibrationStartMs: number | null = null;
  private calibrationCapturedUntilMs = 0;
  private calibrationVersion = 0;
  private calibrationSamples: {
    neckRatio: number;
    shoulderWidthRatio: number;
    noseYNorm: number;
  }[] = [];
  private calibrationEyeSamples: {
    pitchRatio: number;
    gazeY: number;
    irisYRatio: number | null;
  }[] = [];

  private badPostureStartMs: number | null = null;
  private badEyeStartMs: number | null = null;
  private lastEyeOk = true;
  private nextCueId = 1;
  private eyeBannerState: NudgeBannerState = {
    activeCue: null,
    shownAtMs: 0,
    resolvedCue: null,
    resolvedUntilMs: 0,
  };
  private postureBannerState: NudgeBannerState = {
    activeCue: null,
    shownAtMs: 0,
    resolvedCue: null,
    resolvedUntilMs: 0,
  };

  // Rolling window for responsive live score display
  private rollingSamples: {
    ts: number;
    eyeOk: boolean;
    postureOk: boolean;
  }[] = [];

  // Cumulative session metrics for Module 6 Dashboard / Reports
  private sessionStartMs: number | null = null;
  private totalFrames = 0;
  private goodPostureFrames = 0;
  private goodEyeFrames = 0;
  private postureNudgeCount = 0;
  private eyeNudgeCount = 0;
  private postureNudgedFlag = false;
  private eyeNudgedFlag = false;
  private timelineBuckets: Map<
    number,
    { total: number; eyeOk: number; postureOk: number }
  > = new Map();

  // FPS tracking
  private prevTimeMs = 0;
  private currentFps = 0;

  constructor(config: Partial<VisionCoachConfig> = {}) {
    this.config = { ...DEFAULT_VISION_CONFIG, ...config };
  }

  /** Updates the nudge debounce delay (in seconds) without resetting calibration. */
  public setNudgeDelay(sec: number): void {
    if (Number.isFinite(sec) && sec >= 0.5) {
      this.config.nudgeDelaySec = sec;
    }
  }

  /** Converts normalized MediaPipe coordinates (0..1) into pixel space. */
  private toPx(
    landmark: NormalizedLandmark,
    width: number,
    height: number
  ): [number, number] {
    return [landmark.x * width, landmark.y * height];
  }

  /** Starts a guided 1.5-second calibration capture for upright posture + camera eye gaze. */
  public startCalibration(): void {
    this.isGuidedCapturing = true;
    this.calibrationStartMs = null;
    this.calibrationCapturedUntilMs = 0;
    this.calibrationSamples = [];
    this.calibrationEyeSamples = [];
    this.badPostureStartMs = null;
    this.badEyeStartMs = null;
    this.postureNudgedFlag = false;
    this.eyeNudgedFlag = false;
    this.eyeBannerState = {
      activeCue: null,
      shownAtMs: 0,
      resolvedCue: null,
      resolvedUntilMs: 0,
    };
    this.postureBannerState = {
      activeCue: null,
      shownAtMs: 0,
      resolvedCue: null,
      resolvedUntilMs: 0,
    };
  }

  /** Cancels an active guided calibration capture without discarding previous baselines. */
  public cancelCalibration(): void {
    this.isGuidedCapturing = false;
    this.calibrationStartMs = null;
    this.calibrationSamples = [];
    this.calibrationEyeSamples = [];
  }

  /** Sets the user's current upright posture & gaze immediately as the reference baseline. */
  public calibratePosture(
    neckRatio?: number,
    shoulderWidthRatio?: number,
    noseYNorm?: number
  ): boolean {
    const targetNeck = neckRatio ?? this.latestNeckRatio;
    const hasPosture = targetNeck !== null;
    const hasEye = this.latestPitchRatio !== null && this.latestGazeY !== null;
    if (!hasPosture && !hasEye) return false;

    if (targetNeck !== null) {
      this.baselineNeckRatio = targetNeck;
    }

    const targetWidth = shoulderWidthRatio ?? this.latestShoulderWidthRatio;
    if (targetWidth !== null) {
      this.baselineShoulderWidth = targetWidth;
    }

    const targetNoseY = noseYNorm ?? this.latestNoseYNorm;
    if (targetNoseY !== null) {
      this.baselineNoseY = targetNoseY;
    }

    if (this.latestPitchRatio !== null) {
      this.baselinePitchRatio = this.latestPitchRatio;
    }
    if (this.latestGazeY !== null) {
      this.baselineGazeY = this.latestGazeY;
    }
    if (this.latestIrisY !== null) {
      this.baselineIrisY = this.latestIrisY;
    }

    this.isGuidedCapturing = false;
    this.calibrationSamples = [];
    this.calibrationEyeSamples = [];
    this.calibrationStartMs = null;
    this.calibrationVersion += 1;
    this.badPostureStartMs = null;
    this.badEyeStartMs = null;
    this.postureNudgedFlag = false;
    this.eyeNudgedFlag = false;
    this.postureBannerState = {
      activeCue: null,
      shownAtMs: 0,
      resolvedCue: null,
      resolvedUntilMs: 0,
    };
    this.eyeBannerState = {
      activeCue: null,
      shownAtMs: 0,
      resolvedCue: null,
      resolvedUntilMs: 0,
    };
    return true;
  }

  /** Clears live nudge timers, banners, and rolling window (preserves calibration & session summary). */
  public clearLiveState(): void {
    this.cancelCalibration();
    this.calibrationCapturedUntilMs = 0;
    this.badPostureStartMs = null;
    this.badEyeStartMs = null;
    this.postureNudgedFlag = false;
    this.eyeNudgedFlag = false;
    this.lastEyeOk = true;
    this.rollingSamples = [];
    this.prevTimeMs = 0;
    this.currentFps = 0;
    this.eyeBannerState = {
      activeCue: null,
      shownAtMs: 0,
      resolvedCue: null,
      resolvedUntilMs: 0,
    };
    this.postureBannerState = {
      activeCue: null,
      shownAtMs: 0,
      resolvedCue: null,
      resolvedUntilMs: 0,
    };
  }

  /** Resets cumulative session counters and nudge timers (keeps calibration). */
  public resetSession(): void {
    this.sessionStartMs = null;
    this.totalFrames = 0;
    this.goodPostureFrames = 0;
    this.goodEyeFrames = 0;
    this.postureNudgeCount = 0;
    this.eyeNudgeCount = 0;
    this.timelineBuckets.clear();
    this.clearLiveState();
  }

  /** Manages sticky hold + green confirmation banner transitions for a channel. */
  private updateNudgeBanner(
    state: NudgeBannerState,
    kind: VisionNudgeKind,
    isOk: boolean,
    debouncedIssue: NudgeIssue | null,
    nowMs: number
  ): VisionNudgeCue | null {
    if (debouncedIssue) {
      state.resolvedCue = null;
      if (state.activeCue) {
        state.activeCue = {
          ...state.activeCue,
          code: debouncedIssue.code,
          action: debouncedIssue.action,
          detail: debouncedIssue.detail,
        };
      } else {
        state.activeCue = {
          id: this.nextCueId++,
          kind,
          code: debouncedIssue.code,
          phase: "active",
          action: debouncedIssue.action,
          detail: debouncedIssue.detail,
        };
        state.shownAtMs = nowMs;
      }
      return state.activeCue;
    }

    if (state.activeCue) {
      if (nowMs - state.shownAtMs < this.config.nudgeMinHoldMs) {
        return state.activeCue;
      }
      if (isOk) {
        const resolvedCode = state.activeCue.code;
        state.activeCue = null;
        state.resolvedCue = {
          id: this.nextCueId++,
          kind,
          code: resolvedCode,
          phase: "resolved",
          action: kind === "eye" ? "Good eye contact" : "Great posture",
          detail: "Back on target",
        };
        state.resolvedUntilMs = nowMs + this.config.nudgeResolvedDisplayMs;
        return state.resolvedCue;
      }
      return state.activeCue;
    }

    if (state.resolvedCue) {
      if (nowMs < state.resolvedUntilMs) {
        return state.resolvedCue;
      }
      state.resolvedCue = null;
    }

    return null;
  }

  /**
   * Detects side-to-side shoulder lean, forward slouch, sitting too low / slumped
   * in frame, reclining too far back, shoulders dropped out of view, and leaning too close.
   */
  private analyzePosture(
    poseLandmarks: NormalizedLandmark[] | null,
    faceLandmarks: NormalizedLandmark[] | null,
    width: number,
    height: number,
    nowMs: number
  ): PostureCheckResult {
    const hasFace = Boolean(
      faceLandmarks && faceLandmarks.length > FACE_LANDMARK.RIGHT_EYE_OUTER
    );
    const faceNose = hasFace ? faceLandmarks?.[FACE_LANDMARK.NOSE_TIP] : null;
    const poseNose = poseLandmarks?.[POSE_LANDMARK.NOSE] ?? null;
    const activeNose = poseNose ?? faceNose;
    const noseYNorm = activeNose ? activeNose.y : null;

    if (noseYNorm !== null) {
      this.latestNoseYNorm = noseYNorm;
    }

    const lSh = poseLandmarks?.[POSE_LANDMARK.LEFT_SHOULDER];
    const rSh = poseLandmarks?.[POSE_LANDMARK.RIGHT_SHOULDER];

    const lVis = lSh?.visibility ?? 0;
    const rVis = rSh?.visibility ?? 0;
    const shouldersHiddenOrOutOfFrame =
      !lSh ||
      !rSh ||
      lVis < this.config.minVisibility ||
      rVis < this.config.minVisibility ||
      lSh.y > this.config.maxShoulderY ||
      rSh.y > this.config.maxShoulderY;

    // If the candidate's face is visible but shoulders dropped out of the frame,
    // they are sitting too low, slumped down, or cropped too tightly.
    if (shouldersHiddenOrOutOfFrame) {
      if (!hasFace) {
        return {
          ok: true,
          issue: null,
          tiltAngle: 0,
          neckRatio: null,
          shoulderWidthRatio: null,
          noseYNorm,
        };
      }
      if (noseYNorm !== null && noseYNorm > this.config.maxNoseY) {
        return {
          ok: false,
          issue: {
            code: "posture_low",
            action: "Sit upright",
            detail: "Sitting too low — lift into frame",
          },
          tiltAngle: 0,
          neckRatio: null,
          shoulderWidthRatio: null,
          noseYNorm,
        };
      }
      return {
        ok: false,
        issue: {
          code: "posture_shoulders_hidden",
          action: "Show shoulders",
          detail: "Sit upright so shoulders stay visible",
        },
        tiltAngle: 0,
        neckRatio: null,
        shoulderWidthRatio: null,
        noseYNorm,
      };
    }

    if (!activeNose) {
      return {
        ok: true,
        issue: null,
        tiltAngle: 0,
        neckRatio: null,
        shoulderWidthRatio: null,
        noseYNorm: null,
      };
    }

    const [lx, ly] = this.toPx(lSh, width, height);
    const [rx, ry] = this.toPx(rSh, width, height);
    const [, ny] = this.toPx(activeNose, width, height);

    const shoulderWidth = Math.hypot(lx - rx, ly - ry);
    if (shoulderWidth < 1e-6) {
      return {
        ok: true,
        issue: null,
        tiltAngle: 0,
        neckRatio: null,
        shoulderWidthRatio: null,
        noseYNorm,
      };
    }

    // 1. Side-to-side lean (degrees)
    const tiltAngle = Math.abs(
      (Math.atan2(ly - ry, Math.abs(lx - rx) + 1e-6) * 180) / Math.PI
    );

    // 2. Forward slouch (nose-to-shoulder vertical distance / shoulder width)
    const shoulderMidY = (ly + ry) / 2.0;
    const neckRatio = (shoulderMidY - ny) / shoulderWidth;
    const shoulderWidthRatio = shoulderWidth / Math.max(width, 1);

    this.latestNeckRatio = neckRatio;
    this.latestShoulderWidthRatio = shoulderWidthRatio;

    const isLeaning = tiltAngle > this.config.shoulderTiltDeg;
    const isTooLowAbsolute =
      noseYNorm !== null && noseYNorm > this.config.maxNoseY;

    // Optional silent 1.5s auto-calibration (only when autoCalibrateOnStart is enabled)
    if (this.baselineNeckRatio === null) {
      if (
        this.config.autoCalibrateOnStart &&
        !this.isGuidedCapturing &&
        !isLeaning &&
        !isTooLowAbsolute &&
        noseYNorm !== null
      ) {
        if (this.calibrationStartMs === null) {
          this.calibrationStartMs = nowMs;
        }
        this.calibrationSamples.push({
          neckRatio,
          shoulderWidthRatio,
          noseYNorm,
        });

        const elapsed = nowMs - this.calibrationStartMs;
        if (
          elapsed >= this.config.autoCalibrateDurationMs &&
          this.calibrationSamples.length >= 8
        ) {
          this.baselineNeckRatio = median(
            this.calibrationSamples.map((s) => s.neckRatio)
          );
          this.baselineShoulderWidth = median(
            this.calibrationSamples.map((s) => s.shoulderWidthRatio)
          );
          this.baselineNoseY = median(
            this.calibrationSamples.map((s) => s.noseYNorm)
          );
          this.calibrationSamples = [];
          this.calibrationStartMs = null;
        }
      }

      if (isTooLowAbsolute) {
        return {
          ok: false,
          issue: {
            code: "posture_low",
            action: "Sit upright",
            detail: "Sitting too low in camera frame",
          },
          tiltAngle,
          neckRatio,
          shoulderWidthRatio,
          noseYNorm,
        };
      }

      if (isLeaning) {
        return {
          ok: false,
          issue: {
            code: "posture_tilt",
            action: "Level shoulders",
            detail: "Straighten side-to-side lean",
          },
          tiltAngle,
          neckRatio,
          shoulderWidthRatio,
          noseYNorm,
        };
      }
      return {
        ok: true,
        issue: null,
        tiltAngle,
        neckRatio,
        shoulderWidthRatio,
        noseYNorm,
      };
    }

    const noseDropFromBaseline =
      noseYNorm !== null && this.baselineNoseY !== null
        ? noseYNorm - this.baselineNoseY
        : 0;

    const isTooLow =
      isTooLowAbsolute || noseDropFromBaseline > this.config.maxNoseDropNorm;
    const isSlouching =
      neckRatio < this.baselineNeckRatio * (1.0 - this.config.slouchDropRatio);
    const isTooClose =
      this.baselineShoulderWidth !== null &&
      shoulderWidthRatio >
        this.baselineShoulderWidth * this.config.leanInWidthRatio;
    const isLaidBack =
      this.baselineShoulderWidth !== null &&
      (shoulderWidthRatio <
        this.baselineShoulderWidth * this.config.leanBackWidthRatio ||
        (shoulderWidthRatio < this.baselineShoulderWidth * 0.88 &&
          noseDropFromBaseline > 0.055));

    if (isTooLow) {
      return {
        ok: false,
        issue: {
          code: "posture_low",
          action: "Sit upright",
          detail: "Slouching too low in the frame",
        },
        tiltAngle,
        neckRatio,
        shoulderWidthRatio,
        noseYNorm,
      };
    }
    if (isLaidBack) {
      return {
        ok: false,
        issue: {
          code: "posture_back",
          action: "Sit forward",
          detail: "Leaning too far back",
        },
        tiltAngle,
        neckRatio,
        shoulderWidthRatio,
        noseYNorm,
      };
    }
    if (isLeaning) {
      return {
        ok: false,
        issue: {
          code: "posture_tilt",
          action: "Level shoulders",
          detail: "Straighten side-to-side lean",
        },
        tiltAngle,
        neckRatio,
        shoulderWidthRatio,
        noseYNorm,
      };
    }
    if (isSlouching) {
      return {
        ok: false,
        issue: {
          code: "posture_slouch",
          action: "Sit upright",
          detail: "Lift chest back to baseline",
        },
        tiltAngle,
        neckRatio,
        shoulderWidthRatio,
        noseYNorm,
      };
    }
    if (isTooClose) {
      return {
        ok: false,
        issue: {
          code: "posture_close",
          action: "Move back",
          detail: "Leaning too close to camera",
        },
        tiltAngle,
        neckRatio,
        shoulderWidthRatio,
        noseYNorm,
      };
    }

    return {
      ok: true,
      issue: null,
      tiltAngle,
      neckRatio,
      shoulderWidthRatio,
      noseYNorm,
    };
  }

  /**
   * Computes normalized vertical iris position within the eyelid aperture (0 = upper lid, 1 = lower lid).
   * Decreases cleanly when the eyeball rotates upward, while rejecting smiles and eyebrow raises.
   */
  private computeIrisYRatio(faceLandmarks: NormalizedLandmark[]): number | null {
    if (faceLandmarks.length < 478) return null;

    const lUpper = faceLandmarks[FACE_LANDMARK.LEFT_EYE_UPPER];
    const lLower = faceLandmarks[FACE_LANDMARK.LEFT_EYE_LOWER];
    const lIris = faceLandmarks[FACE_LANDMARK.LEFT_IRIS];
    const rUpper = faceLandmarks[FACE_LANDMARK.RIGHT_EYE_UPPER];
    const rLower = faceLandmarks[FACE_LANDMARK.RIGHT_EYE_LOWER];
    const rIris = faceLandmarks[FACE_LANDMARK.RIGHT_IRIS];

    const ratios: number[] = [];
    if (lUpper && lLower && lIris) {
      const h = lLower.y - lUpper.y;
      if (h > 0.004) {
        ratios.push((lIris.y - lUpper.y) / h);
      }
    }
    if (rUpper && rLower && rIris) {
      const h = rLower.y - rUpper.y;
      if (h > 0.004) {
        ratios.push((rIris.y - rUpper.y) / h);
      }
    }

    if (ratios.length === 0) return null;
    const avg = ratios.reduce((sum, v) => sum + v, 0) / ratios.length;
    return Math.max(-0.5, Math.min(1.5, avg));
  }

  /**
   * Detects head pose (yaw/pitch) + eye gaze (blendshapes & vertical iris landmarks),
   * using calibrated relative upward deltas so laptop camera angles don't mask looking up,
   * while filtering out natural blinks so blinking does not lower the score.
   */
  private analyzeEyeContact(
    faceLandmarks: NormalizedLandmark[],
    faceBlendshapes: Category[] | null,
    width: number,
    height: number
  ): EyeCheckResult {
    const noseLm = faceLandmarks[FACE_LANDMARK.NOSE_TIP];
    const lEyeLm = faceLandmarks[FACE_LANDMARK.LEFT_EYE_OUTER];
    const rEyeLm = faceLandmarks[FACE_LANDMARK.RIGHT_EYE_OUTER];
    const chinLm = faceLandmarks[FACE_LANDMARK.CHIN];

    if (!noseLm || !lEyeLm || !rEyeLm || !chinLm) {
      return {
        ok: true,
        issue: null,
        yawRatio: 0,
        pitchRatio: 0.45,
        pitchUpDelta: null,
        gazeHorizontal: 0,
        gazeDown: 0,
        gazeUp: 0,
        rawGazeY: 0,
        gazeUpDelta: null,
        irisYRatio: null,
        irisUpDelta: null,
        gazeX: 0,
        gazeY: 0,
        isBlinking: false,
      };
    }

    const nose = this.toPx(noseLm, width, height);
    const lEye = this.toPx(lEyeLm, width, height);
    const rEye = this.toPx(rEyeLm, width, height);
    const chin = this.toPx(chinLm, width, height);

    // 1. Head Yaw (turning head left or right)
    const dLeft = Math.hypot(nose[0] - lEye[0], nose[1] - lEye[1]);
    const dRight = Math.hypot(nose[0] - rEye[0], nose[1] - rEye[1]);
    const yawRatio = Math.abs(dLeft - dRight) / (dLeft + dRight + 1e-6);

    // 2. Head Pitch (tilting head down at notes or up)
    const eyeMidY = (lEye[1] + rEye[1]) / 2.0;
    const faceHeight = chin[1] - eyeMidY;
    const pitchRatio =
      faceHeight >= 1e-6 ? (nose[1] - eyeMidY) / faceHeight : 0.45;

    // 3. Eye Blink & Gaze from Face Blendshapes + Vertical Iris Landmarks
    const hasBlendshapes = Boolean(faceBlendshapes && faceBlendshapes.length > 0);
    const blinkL = getBlendshapeScore(faceBlendshapes, "eyeBlinkLeft");
    const blinkR = getBlendshapeScore(faceBlendshapes, "eyeBlinkRight");
    const isBlinking =
      hasBlendshapes &&
      blinkL > this.config.blinkThreshold &&
      blinkR > this.config.blinkThreshold;

    const irisYRatio = isBlinking ? null : this.computeIrisYRatio(faceLandmarks);

    let gazeHorizontal = 0;
    let lookDown = 0;
    let lookUp = 0;
    let gazeX = 0;
    let rawGazeY = 0;

    if (hasBlendshapes) {
      const outL = getBlendshapeScore(faceBlendshapes, "eyeLookOutLeft");
      const inL = getBlendshapeScore(faceBlendshapes, "eyeLookInLeft");
      const outR = getBlendshapeScore(faceBlendshapes, "eyeLookOutRight");
      const inR = getBlendshapeScore(faceBlendshapes, "eyeLookInRight");
      const downL = getBlendshapeScore(faceBlendshapes, "eyeLookDownLeft");
      const downR = getBlendshapeScore(faceBlendshapes, "eyeLookDownRight");
      const upL = getBlendshapeScore(faceBlendshapes, "eyeLookUpLeft");
      const upR = getBlendshapeScore(faceBlendshapes, "eyeLookUpRight");

      const lookLeft = (outL + inR) / 2;
      const lookRight = (inL + outR) / 2;
      gazeHorizontal = Math.max(lookLeft, lookRight);
      gazeX = lookRight - lookLeft;

      lookDown = (downL + downR) / 2;
      lookUp = (upL + upR) / 2;
      rawGazeY = lookDown - lookUp;
    } else if (faceLandmarks.length >= 478) {
      // Iris landmark fallback if blendshapes are unavailable
      const lInner = faceLandmarks[FACE_LANDMARK.LEFT_EYE_INNER];
      const rInner = faceLandmarks[FACE_LANDMARK.RIGHT_EYE_INNER];
      const lIris = faceLandmarks[FACE_LANDMARK.LEFT_IRIS];
      const rIris = faceLandmarks[FACE_LANDMARK.RIGHT_IRIS];

      if (lInner && rInner && lIris && rIris) {
        const lWidth = Math.abs(lInner.x - lEyeLm.x) + 1e-6;
        const lCenterX = (lEyeLm.x + lInner.x) / 2;
        const lOffset = (lIris.x - lCenterX) / lWidth;

        const rWidth = Math.abs(rEyeLm.x - rInner.x) + 1e-6;
        const rCenterX = (rInner.x + rEyeLm.x) / 2;
        const rOffset = (rIris.x - rCenterX) / rWidth;

        const avgOffset = (lOffset + rOffset) / 2;
        gazeHorizontal = Math.abs(avgOffset);
        gazeX = -avgOffset * 2;
      }
      if (irisYRatio !== null) {
        rawGazeY = (irisYRatio - 0.5) * 2;
      }
    }

    // Track latest non-blinking eye readings for instant calibration fallback
    if (!isBlinking) {
      this.latestPitchRatio = pitchRatio;
      this.latestGazeY = rawGazeY;
      if (irisYRatio !== null) {
        this.latestIrisY = irisYRatio;
      }
    }

    // Positive deltas mean shifting UPWARD relative to the user's calibrated camera-lens baseline
    const pitchUpDelta =
      this.baselinePitchRatio !== null
        ? this.baselinePitchRatio - pitchRatio
        : null;
    const gazeUpDelta =
      this.baselineGazeY !== null ? this.baselineGazeY - rawGazeY : null;
    const irisUpDelta =
      this.baselineIrisY !== null && irisYRatio !== null
        ? this.baselineIrisY - irisYRatio
        : null;

    // Zero vertical gaze vector around calibrated baseline for cleaner wireframe direction
    const gazeY = Math.max(
      -1,
      Math.min(
        1,
        this.baselineGazeY !== null ? rawGazeY - this.baselineGazeY : rawGazeY
      )
    );

    const baseMetrics = {
      yawRatio,
      pitchRatio,
      pitchUpDelta,
      gazeHorizontal,
      gazeDown: lookDown,
      gazeUp: lookUp,
      rawGazeY,
      gazeUpDelta,
      irisYRatio,
      irisUpDelta,
      gazeX,
      gazeY,
    };

    if (isBlinking) {
      return {
        ...baseMetrics,
        ok: this.lastEyeOk,
        issue: null,
        isBlinking: true,
      };
    }

    if (yawRatio > this.config.yawThreshold) {
      return {
        ...baseMetrics,
        ok: false,
        issue: {
          code: "eye_yaw",
          action: "Look at camera",
          detail: "Head turned away from lens",
        },
        isBlinking: false,
      };
    }
    if (pitchRatio > this.config.pitchHigh) {
      return {
        ...baseMetrics,
        ok: false,
        issue: {
          code: "eye_down",
          action: "Eyes up",
          detail: "Avoid looking down at notes",
        },
        isBlinking: false,
      };
    }

    // Head tilted upward: use calibrated relative pitch when available so low webcams don't false-trigger
    const headTiltedUp =
      pitchUpDelta !== null
        ? pitchUpDelta > this.config.pitchUpDeltaThreshold || pitchRatio < 0.14
        : pitchRatio < this.config.pitchLow;

    if (headTiltedUp) {
      return {
        ...baseMetrics,
        ok: false,
        issue: {
          code: "eye_up",
          action: "Lower gaze",
          detail: "Look straight into the lens",
        },
        isBlinking: false,
      };
    }

    const gazeOffSideways = hasBlendshapes
      ? gazeHorizontal > this.config.gazeHorizontalThreshold
      : gazeHorizontal > this.config.irisOffsetThreshold;

    if (gazeOffSideways) {
      return {
        ...baseMetrics,
        ok: false,
        issue: {
          code: "eye_gaze_side",
          action: "Look at camera",
          detail: "Eyes drifted to the side",
        },
        isBlinking: false,
      };
    }
    if (lookDown > this.config.gazeDownThreshold) {
      return {
        ...baseMetrics,
        ok: false,
        issue: {
          code: "eye_down",
          action: "Eyes up",
          detail: "Avoid reading notes below",
        },
        isBlinking: false,
      };
    }

    // Upward eye gaze: absolute ceiling + calibrated relative vertical gaze & vertical iris checks
    const strongRelativeGazeUp =
      gazeUpDelta !== null && gazeUpDelta > this.config.gazeUpDeltaThreshold;
    const combinedGazeAndIrisUp =
      gazeUpDelta !== null &&
      gazeUpDelta > this.config.gazeUpCombinedDeltaThreshold &&
      irisUpDelta !== null &&
      irisUpDelta > this.config.irisUpDeltaThreshold;
    const combinedGazeAndPitchUp =
      gazeUpDelta !== null &&
      gazeUpDelta > this.config.gazeUpCombinedDeltaThreshold &&
      pitchUpDelta !== null &&
      pitchUpDelta > this.config.pitchUpCombinedDeltaThreshold;

    if (
      lookUp > this.config.gazeUpThreshold ||
      strongRelativeGazeUp ||
      combinedGazeAndIrisUp ||
      combinedGazeAndPitchUp
    ) {
      return {
        ...baseMetrics,
        ok: false,
        issue: {
          code: "eye_up",
          action: "Lower gaze",
          detail: "Eyes looking above camera",
        },
        isBlinking: false,
      };
    }

    return {
      ...baseMetrics,
      ok: true,
      issue: null,
      isBlinking: false,
    };
  }

  /**
   * Processes one video frame's Face + Blendshape + Pose landmarks.
   * Call from the requestAnimationFrame loop in `useVisionCoach`.
   */
  public processLandmarks(
    faceLandmarks: NormalizedLandmark[] | null,
    faceBlendshapes: Category[] | null,
    poseLandmarks: NormalizedLandmark[] | null,
    width: number,
    height: number,
    nowMs: number,
    trackSession = true
  ): VisionCoachFrameResult {
    // Update smoothed FPS
    if (this.prevTimeMs > 0) {
      const dtSec = (nowMs - this.prevTimeMs) / 1000;
      if (dtSec > 0 && dtSec < 2) {
        this.currentFps =
          this.currentFps === 0
            ? 1 / dtSec
            : 0.9 * this.currentFps + 0.1 * (1 / dtSec);
      }
    }
    this.prevTimeMs = nowMs;

    const delayMs = this.config.nudgeDelaySec * 1000;
    if (trackSession) {
      if (this.sessionStartMs === null) {
        this.sessionStartMs = nowMs;
      }
      this.totalFrames += 1;
    }
    const inStartGrace =
      trackSession &&
      this.sessionStartMs !== null &&
      nowMs - this.sessionStartMs < this.config.sessionStartGraceMs;

    // --- 1. Posture Evaluation ---
    const postureRes = this.analyzePosture(
      poseLandmarks,
      faceLandmarks,
      width,
      height,
      nowMs
    );
    const tiltAngle = postureRes.tiltAngle;
    const neckRatio = postureRes.neckRatio;
    const shoulderWidthRatio = postureRes.shoulderWidthRatio;
    const noseYNorm = postureRes.noseYNorm;

    // --- 2. Eye Contact Raw Evaluation ---
    const hasFace = Boolean(
      faceLandmarks && faceLandmarks.length > FACE_LANDMARK.RIGHT_EYE_OUTER
    );
    let rawEyeOk = true;
    let rawEyeIssue: NudgeIssue | null = null;
    let yawRatio = 0;
    let pitchRatio = 0.45;
    let pitchUpDelta: number | null = null;
    let gazeHorizontal = 0;
    let gazeDown = 0;
    let gazeUp = 0;
    let rawGazeY = 0;
    let gazeUpDelta: number | null = null;
    let irisYRatio: number | null = null;
    let irisUpDelta: number | null = null;
    let gazeX = 0;
    let gazeY = 0;
    let isBlinking = false;

    if (hasFace && faceLandmarks) {
      const res = this.analyzeEyeContact(
        faceLandmarks,
        faceBlendshapes,
        width,
        height
      );
      rawEyeOk = res.ok;
      rawEyeIssue = res.issue;
      yawRatio = res.yawRatio;
      pitchRatio = res.pitchRatio;
      pitchUpDelta = res.pitchUpDelta;
      gazeHorizontal = res.gazeHorizontal;
      gazeDown = res.gazeDown;
      gazeUp = res.gazeUp;
      rawGazeY = res.rawGazeY;
      gazeUpDelta = res.gazeUpDelta;
      irisYRatio = res.irisYRatio;
      irisUpDelta = res.irisUpDelta;
      gazeX = res.gazeX;
      gazeY = res.gazeY;
      isBlinking = res.isBlinking;
    }

    // --- 3. Guided 1.5s Calibration Capture ---
    let calibrationProgress =
      this.baselineGazeY !== null || this.baselineNeckRatio !== null ? 1 : 0;
    let calibrationHint: string | null = null;
    const wasCapturingThisFrame = this.isGuidedCapturing;

    if (this.isGuidedCapturing) {
      if (this.calibrationStartMs === null) {
        this.calibrationStartMs = nowMs;
      }

      if (hasFace && !isBlinking) {
        this.calibrationEyeSamples.push({
          pitchRatio,
          gazeY: rawGazeY,
          irisYRatio,
        });
      } else if (!hasFace) {
        calibrationHint = "Center your face and look at the camera lens";
      }

      if (
        neckRatio !== null &&
        shoulderWidthRatio !== null &&
        noseYNorm !== null &&
        tiltAngle <= this.config.shoulderTiltDeg * 1.4 &&
        noseYNorm <= this.config.maxNoseY
      ) {
        this.calibrationSamples.push({
          neckRatio,
          shoulderWidthRatio,
          noseYNorm,
        });
      }

      const elapsed = nowMs - this.calibrationStartMs;
      calibrationProgress = Math.min(
        1,
        Math.max(0, elapsed / Math.max(200, this.config.autoCalibrateDurationMs))
      );

      const minEyeSamples = 5;
      const timedOutWithFallback =
        elapsed >= this.config.autoCalibrateDurationMs + 1500 &&
        this.calibrationEyeSamples.length >= 1;

      if (
        (elapsed >= this.config.autoCalibrateDurationMs &&
          this.calibrationEyeSamples.length >= minEyeSamples) ||
        timedOutWithFallback
      ) {
        this.baselinePitchRatio = median(
          this.calibrationEyeSamples.map((s) => s.pitchRatio)
        );
        this.baselineGazeY = median(
          this.calibrationEyeSamples.map((s) => s.gazeY)
        );
        const validIris = this.calibrationEyeSamples
          .map((s) => s.irisYRatio)
          .filter((v): v is number => v !== null);
        if (validIris.length >= 3) {
          this.baselineIrisY = median(validIris);
        }

        if (this.calibrationSamples.length >= 3) {
          this.baselineNeckRatio = median(
            this.calibrationSamples.map((s) => s.neckRatio)
          );
          this.baselineShoulderWidth = median(
            this.calibrationSamples.map((s) => s.shoulderWidthRatio)
          );
          this.baselineNoseY = median(
            this.calibrationSamples.map((s) => s.noseYNorm)
          );
        } else if (
          this.baselineNeckRatio === null &&
          this.latestNeckRatio !== null
        ) {
          this.baselineNeckRatio = this.latestNeckRatio;
          if (this.latestShoulderWidthRatio !== null) {
            this.baselineShoulderWidth = this.latestShoulderWidthRatio;
          }
          if (this.latestNoseYNorm !== null) {
            this.baselineNoseY = this.latestNoseYNorm;
          }
        }

        this.isGuidedCapturing = false;
        this.calibrationStartMs = null;
        this.calibrationSamples = [];
        this.calibrationEyeSamples = [];
        this.calibrationVersion += 1;
        this.calibrationCapturedUntilMs =
          nowMs + this.config.calibrationCapturedDisplayMs;
        calibrationProgress = 1;
        calibrationHint = null;

        // Refresh deltas immediately on the completion frame
        pitchUpDelta = this.baselinePitchRatio - pitchRatio;
        gazeUpDelta = this.baselineGazeY - rawGazeY;
        irisUpDelta =
          this.baselineIrisY !== null && irisYRatio !== null
            ? this.baselineIrisY - irisYRatio
            : null;
        gazeY = Math.max(-1, Math.min(1, rawGazeY - this.baselineGazeY));
      } else if (
        elapsed >= this.config.autoCalibrateDurationMs &&
        this.calibrationEyeSamples.length < minEyeSamples
      ) {
        calibrationHint = "Hold still and look directly at the camera lens";
      }
    }

    // --- 4. Posture & Eye Debounce / Nudge Handling ---
    let postureOk = postureRes.ok;
    let debouncedPostureIssue: NudgeIssue | null = null;
    let eyeOk = rawEyeOk;
    let debouncedEyeIssue: NudgeIssue | null = null;

    if (wasCapturingThisFrame) {
      // Suppress nudges and penalties during the 1.5s guided capture window
      postureOk = true;
      eyeOk = true;
      this.badPostureStartMs = null;
      this.badEyeStartMs = null;
      this.postureNudgedFlag = false;
      this.eyeNudgedFlag = false;
      if (trackSession) {
        this.goodPostureFrames += 1;
        this.goodEyeFrames += 1;
      }
    } else {
      if (postureOk) {
        if (trackSession) this.goodPostureFrames += 1;
        this.badPostureStartMs = null;
        this.postureNudgedFlag = false;
      } else {
        if (this.badPostureStartMs === null) {
          this.badPostureStartMs = nowMs;
        } else if (nowMs - this.badPostureStartMs >= delayMs) {
          debouncedPostureIssue = postureRes.issue;
          if (trackSession && !this.postureNudgedFlag) {
            this.postureNudgeCount += 1;
            this.postureNudgedFlag = true;
          }
        }
      }

      if (hasFace) {
        if (!isBlinking) {
          this.lastEyeOk = eyeOk;
        }

        if (eyeOk || inStartGrace) {
          if (trackSession) this.goodEyeFrames += 1;
          this.badEyeStartMs = null;
          this.eyeNudgedFlag = false;
        } else {
          if (this.badEyeStartMs === null) {
            this.badEyeStartMs = nowMs;
          } else if (nowMs - this.badEyeStartMs >= delayMs) {
            debouncedEyeIssue = rawEyeIssue;
            if (trackSession && !this.eyeNudgedFlag) {
              this.eyeNudgeCount += 1;
              this.eyeNudgedFlag = true;
            }
          }
        }
      } else {
        eyeOk = inStartGrace;
        this.lastEyeOk = inStartGrace;
        if (inStartGrace) {
          if (trackSession) this.goodEyeFrames += 1;
          this.badEyeStartMs = null;
          this.eyeNudgedFlag = false;
        } else if (this.badEyeStartMs === null) {
          this.badEyeStartMs = nowMs;
        } else if (nowMs - this.badEyeStartMs >= delayMs) {
          debouncedEyeIssue = {
            code: "face_missing",
            action: "Center face",
            detail: "Step back into camera frame",
          };
          if (trackSession && !this.eyeNudgedFlag) {
            this.eyeNudgeCount += 1;
            this.eyeNudgedFlag = true;
          }
        }
      }
    }

    const postureNudgeCue = wasCapturingThisFrame
      ? null
      : this.updateNudgeBanner(
          this.postureBannerState,
          "posture",
          postureOk,
          debouncedPostureIssue,
          nowMs
        );

    // Record 5-second timeline bucket for post-session presence breakdown
    if (trackSession && this.sessionStartMs !== null) {
      const elapsedSec = Math.max(0, (nowMs - this.sessionStartMs) / 1000);
      const bucketIdx = Math.min(
        59,
        Math.floor(elapsedSec / Math.max(1, this.config.timelineBucketSec))
      );
      const bucket = this.timelineBuckets.get(bucketIdx) ?? {
        total: 0,
        eyeOk: 0,
        postureOk: 0,
      };
      bucket.total += 1;
      if (eyeOk || inStartGrace) bucket.eyeOk += 1;
      if (postureOk) bucket.postureOk += 1;
      this.timelineBuckets.set(bucketIdx, bucket);
    }

    const eyeNudgeCue = wasCapturingThisFrame
      ? null
      : this.updateNudgeBanner(
          this.eyeBannerState,
          "eye",
          eyeOk,
          debouncedEyeIssue,
          nowMs
        );

    // --- 5. Responsive Rolling Live Scores (runs even in preview mode) ---
    this.rollingSamples.push({ ts: nowMs, eyeOk, postureOk });
    const cutoffMs = nowMs - this.config.rollingWindowMs;
    while (
      this.rollingSamples.length > 0 &&
      this.rollingSamples[0].ts < cutoffMs
    ) {
      this.rollingSamples.shift();
    }

    const sampleCount = this.rollingSamples.length;
    const liveEyeContactScore =
      sampleCount > 0
        ? Math.round(
            (this.rollingSamples.filter((s) => s.eyeOk).length / sampleCount) *
              1000
          ) / 10
        : 100;
    const livePostureScore =
      sampleCount > 0
        ? Math.round(
            (this.rollingSamples.filter((s) => s.postureOk).length /
              sampleCount) *
              1000
          ) / 10
        : 100;

    const summary = this.getSessionSummary();
    const isCalibrated =
      this.baselineGazeY !== null || this.baselineNeckRatio !== null;
    const isCalibrating =
      this.isGuidedCapturing ||
      (this.config.autoCalibrateOnStart &&
        this.baselineNeckRatio === null &&
        this.calibrationSamples.length > 0);
    const calibrationCapturedNotice =
      !this.isGuidedCapturing && nowMs < this.calibrationCapturedUntilMs;

    const round3 = (v: number | null) =>
      v !== null ? Math.round(v * 1000) / 1000 : null;
    const round2 = (v: number | null) =>
      v !== null ? Math.round(v * 100) / 100 : null;

    return {
      postureOk,
      eyeContactOk: eyeOk,
      postureNudge:
        postureNudgeCue?.phase === "active" ? postureNudgeCue.action : null,
      eyeNudge: eyeNudgeCue?.phase === "active" ? eyeNudgeCue.action : null,
      eyeNudgeCue,
      postureNudgeCue,
      eyeContactScore: liveEyeContactScore,
      postureScore: livePostureScore,
      liveEyeContactScore,
      livePostureScore,
      isCalibrating,
      isCalibrated,
      calibrationProgress,
      calibrationCapturedNotice,
      calibrationVersion: this.calibrationVersion,
      calibrationHint,
      isBlinking,
      gazeX,
      gazeY,
      baselineNeckRatio: this.baselineNeckRatio,
      baselineShoulderWidth: this.baselineShoulderWidth,
      baselinePitchRatio: this.baselinePitchRatio,
      baselineGazeY: this.baselineGazeY,
      baselineIrisY: this.baselineIrisY,
      debug: {
        fps: Math.round(this.currentFps * 10) / 10,
        tiltAngle: Math.round(tiltAngle * 10) / 10,
        neckRatio: round3(neckRatio),
        baselineNeckRatio: round3(this.baselineNeckRatio),
        shoulderWidthRatio: round3(shoulderWidthRatio),
        noseYNorm: round3(noseYNorm),
        baselineNoseY: round3(this.baselineNoseY),
        yawRatio: Math.round(yawRatio * 1000) / 1000,
        pitchRatio: Math.round(pitchRatio * 1000) / 1000,
        baselinePitchRatio: round3(this.baselinePitchRatio),
        pitchUpDelta: round3(pitchUpDelta),
        gazeHorizontal: Math.round(gazeHorizontal * 100) / 100,
        gazeDown: Math.round(gazeDown * 100) / 100,
        gazeUp: Math.round(gazeUp * 100) / 100,
        rawGazeY: Math.round(rawGazeY * 100) / 100,
        baselineGazeY: round2(this.baselineGazeY),
        gazeUpDelta: round2(gazeUpDelta),
        irisYRatio: round3(irisYRatio),
        baselineIrisY: round3(this.baselineIrisY),
        irisUpDelta: round3(irisUpDelta),
        isCalibrated,
        isBlinking,
      },
      summary,
    };
  }

  /** Exports cumulative session metrics for Module 6 (Dashboard & Report). */
  public getSessionSummary(): VisionSessionSummary {
    if (this.totalFrames === 0) {
      return {
        postureScore: 100,
        eyeContactScore: 100,
        postureNudges: 0,
        eyeNudges: 0,
        totalFrames: 0,
      };
    }

    const timeline: VisionTimelineBucket[] = [...this.timelineBuckets.entries()]
      .sort(([a], [b]) => a - b)
      .map(([bucketIdx, stats]) => ({
        sec: bucketIdx * this.config.timelineBucketSec,
        eyeContact:
          stats.total > 0 ? Math.round((stats.eyeOk / stats.total) * 100) : 100,
        posture:
          stats.total > 0 ? Math.round((stats.postureOk / stats.total) * 100) : 100,
      }));

    return {
      postureScore:
        Math.round((this.goodPostureFrames / this.totalFrames) * 1000) / 10,
      eyeContactScore:
        Math.round((this.goodEyeFrames / this.totalFrames) * 1000) / 10,
      postureNudges: this.postureNudgeCount,
      eyeNudges: this.eyeNudgeCount,
      totalFrames: this.totalFrames,
      timeline,
    };
  }
}

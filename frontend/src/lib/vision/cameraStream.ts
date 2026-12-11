/**
 * Pure helpers for building getUserMedia camera constraints and reliably
 * switching between video input devices without falling back to the default webcam.
 */

export interface RequestCameraOptions {
  /** Retry once after a short delay if switching cameras hits a transient NotReadableError. */
  retryOnBusy?: boolean;
  /** Delay (ms) before retrying on transient NotReadableError. */
  busyRetryDelayMs?: number;
}

/**
 * Builds MediaStreamConstraints for either an explicitly chosen camera or the default front camera.
 *
 * When a `deviceId` is provided, we always use `{ exact: deviceId }` without mandatory `min`
 * constraints or `aspectRatio` hints: using `{ ideal: deviceId }` alongside strict HD constraints
 * causes browsers (especially Chromium) to compute a lower fitness distance for a 720p built-in
 * webcam and silently ignore the user's selected camera (e.g. 4:3 USB cams, phone/virtual cams).
 */
export function buildCameraConstraints(
  deviceId?: string,
  relaxed = false
): MediaStreamConstraints {
  const trimmedId = deviceId?.trim();

  if (trimmedId) {
    if (relaxed) {
      return {
        video: { deviceId: { exact: trimmedId } },
        audio: false,
      };
    }

    return {
      video: {
        deviceId: { exact: trimmedId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    };
  }

  if (relaxed) {
    return { video: true, audio: false };
  }

  return {
    video: {
      facingMode: "user",
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    },
    audio: false,
  };
}

function getErrorName(err: unknown): string | null {
  if (err && typeof err === "object" && "name" in err) {
    const name = (err as { name?: unknown }).name;
    return typeof name === "string" ? name : null;
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Requests a video MediaStream for the requested camera, falling back to relaxed
 * constraints (still pinned to the exact `deviceId`) if the camera rejects HD hints,
 * and retrying once if Windows camera drivers report a transient busy state during switching.
 */
export async function requestCameraStream(
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
  deviceId?: string,
  options: RequestCameraOptions = {}
): Promise<MediaStream> {
  const { retryOnBusy = false, busyRetryDelayMs = 250 } = options;

  const attempt = async (): Promise<MediaStream> => {
    try {
      return await getUserMedia(buildCameraConstraints(deviceId, false));
    } catch (err) {
      if (getErrorName(err) === "OverconstrainedError") {
        return await getUserMedia(buildCameraConstraints(deviceId, true));
      }
      throw err;
    }
  };

  try {
    return await attempt();
  } catch (err) {
    if (retryOnBusy && getErrorName(err) === "NotReadableError") {
      await sleep(busyRetryDelayMs);
      return await attempt();
    }
    throw err;
  }
}

/**
 * Robust import + validation + normalization for external keypoint files
 * (JSON or CSV) produced by third-party / open-source hand trackers such as
 * MediaPipe Hands.
 *
 * Responsibilities:
 *   - Parse MediaPipe-style JSON frames, raw {@link HandFrameSample} JSON, or a
 *     long-format CSV (one row per landmark).
 *   - Drop invalid frames (wrong landmark count, non-finite numbers) with
 *     warnings, keep frames time-ordered, and de-duplicate timestamps.
 *   - Normalize pixel coordinates to the 0..1 range (using an explicit image
 *     size when given, otherwise the observed extent).
 *   - Correct orientation (left/right hand, mirrored or flipped camera).
 *   - Fill gaps from missing frames / uneven FPS by linear interpolation.
 *
 * All landmark→sample conversion is delegated to
 * {@link mediaPipeFramesToSamples} so there is a single mapping implementation.
 */

import { HandFrameSample } from '../types/analysis';
import {
  MediaPipeFrame,
  MediaPipeLandmark,
  mediaPipeFramesToSamples,
} from './handTrackerAdapter';

export type CoordinateSpace = 'normalized' | 'pixel';

export interface KeypointImportOptions {
  /** Image width in pixels, when the source uses pixel coordinates. */
  imageWidth?: number;
  /** Image height in pixels, when the source uses pixel coordinates. */
  imageHeight?: number;
  /** Mirror the horizontal axis (e.g. front/reflected camera). */
  mirrorHorizontal?: boolean;
  /** Flip the vertical axis (e.g. upside-down source). */
  flipVertical?: boolean;
  /** Reported handedness; 'Left' implies a horizontal mirror to canonicalize. */
  handedness?: 'Left' | 'Right';
  /** Force the coordinate space instead of auto-detecting it. */
  coordinateSpace?: CoordinateSpace;
  /** Interpolate frames across time gaps (default true). */
  fillMissing?: boolean;
}

export interface KeypointImportMeta {
  frameCount: number;
  coordinateSpace: CoordinateSpace;
  filledFrames: number;
  estimatedFps: number;
  mirrored: boolean;
}

export interface KeypointImportResult {
  samples: HandFrameSample[];
  warnings: string[];
  meta: KeypointImportMeta;
}

const REQUIRED_LANDMARKS = 21;
const PIXEL_DETECT_THRESHOLD = 1.5;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

// ---------------------------------------------------------------------------
// CSV parsing (long format: one row per landmark)
// ---------------------------------------------------------------------------

/** Column aliases accepted in the CSV header (case-insensitive). */
const CSV_COLUMNS: Record<string, string[]> = {
  frame: ['frame', 'frameindex', 'frame_index', 'frameid'],
  timestamp: ['timestamp', 'timestampms', 'timestamp_ms', 'time', 'time_ms'],
  landmark: ['landmark', 'landmarkindex', 'landmark_index', 'lm', 'point', 'id'],
  x: ['x'],
  y: ['y'],
  z: ['z'],
  visibility: ['visibility', 'vis', 'confidence', 'score'],
};

function resolveColumn(header: string[], key: string): number {
  const aliases = CSV_COLUMNS[key];
  for (let i = 0; i < header.length; i++) {
    if (aliases.includes(header[i])) return i;
  }
  return -1;
}

/**
 * Parse a long-format CSV into MediaPipe-style frames. Required columns:
 * timestamp, landmark index, x, y. Optional: frame, z, visibility.
 */
export function parseKeypointCsv(text: string): MediaPipeFrame[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new Error('CSV has no data rows.');
  }
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const ci = {
    frame: resolveColumn(header, 'frame'),
    timestamp: resolveColumn(header, 'timestamp'),
    landmark: resolveColumn(header, 'landmark'),
    x: resolveColumn(header, 'x'),
    y: resolveColumn(header, 'y'),
    z: resolveColumn(header, 'z'),
    visibility: resolveColumn(header, 'visibility'),
  };
  if (ci.timestamp < 0 || ci.landmark < 0 || ci.x < 0 || ci.y < 0) {
    throw new Error(
      'CSV must have columns for timestamp, landmark index, x and y.'
    );
  }

  // Group rows by timestamp (fallback to frame index).
  const byKey = new Map<
    number,
    { frameIndex: number; timestampMs: number; landmarks: Map<number, MediaPipeLandmark> }
  >();
  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r].split(',');
    const timestampMs = Number(cols[ci.timestamp]);
    const landmarkIdx = Number(cols[ci.landmark]);
    const x = Number(cols[ci.x]);
    const y = Number(cols[ci.y]);
    if (!isFiniteNumber(timestampMs) || !isFiniteNumber(landmarkIdx)) continue;
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) continue;
    const frameIndex = ci.frame >= 0 ? Number(cols[ci.frame]) : timestampMs;
    const key = ci.frame >= 0 && isFiniteNumber(frameIndex) ? frameIndex : timestampMs;

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        frameIndex: isFiniteNumber(frameIndex) ? frameIndex : key,
        timestampMs,
        landmarks: new Map(),
      };
      byKey.set(key, entry);
    }
    const z = ci.z >= 0 ? Number(cols[ci.z]) : 0;
    const visibility = ci.visibility >= 0 ? Number(cols[ci.visibility]) : 1;
    entry.landmarks.set(landmarkIdx, {
      x,
      y,
      z: isFiniteNumber(z) ? z : 0,
      visibility: isFiniteNumber(visibility) ? visibility : 1,
    });
  }

  const frames: MediaPipeFrame[] = [];
  for (const entry of byKey.values()) {
    const maxIdx = Math.max(...entry.landmarks.keys());
    const landmarks: MediaPipeLandmark[] = [];
    for (let i = 0; i <= maxIdx; i++) {
      landmarks.push(entry.landmarks.get(i) ?? { x: 0, y: 0, z: 0, visibility: 0 });
    }
    frames.push({
      frameIndex: entry.frameIndex,
      timestampMs: entry.timestampMs,
      landmarks,
    });
  }
  frames.sort((a, b) => a.timestampMs - b.timestampMs);
  return frames;
}

// ---------------------------------------------------------------------------
// MediaPipe frame normalization
// ---------------------------------------------------------------------------

function cloneLandmark(l: MediaPipeLandmark): MediaPipeLandmark {
  return { x: l.x, y: l.y, z: l.z, visibility: l.visibility };
}

function lerpLandmark(
  a: MediaPipeLandmark,
  b: MediaPipeLandmark,
  t: number
): MediaPipeLandmark {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    visibility:
      (a.visibility ?? 1) + ((b.visibility ?? 1) - (a.visibility ?? 1)) * t,
  };
}

/**
 * Validate and normalize MediaPipe-style frames. Returns clean, time-ordered,
 * 0..1-normalized frames plus warnings and metadata.
 */
export function normalizeMediaPipeFrames(
  input: MediaPipeFrame[],
  options: KeypointImportOptions = {}
): { frames: MediaPipeFrame[]; warnings: string[]; meta: KeypointImportMeta } {
  const warnings: string[] = [];
  if (!Array.isArray(input)) {
    throw new Error('Expected an array of frames.');
  }

  // 1) Validate per-frame landmark count and finiteness.
  let valid = input.filter((f, i) => {
    if (!f || !Array.isArray(f.landmarks) || f.landmarks.length < REQUIRED_LANDMARKS) {
      warnings.push(`Dropped frame ${i}: fewer than ${REQUIRED_LANDMARKS} landmarks.`);
      return false;
    }
    if (!isFiniteNumber(f.timestampMs)) {
      warnings.push(`Dropped frame ${i}: non-finite timestamp.`);
      return false;
    }
    const bad = f.landmarks
      .slice(0, REQUIRED_LANDMARKS)
      .some((l) => !isFiniteNumber(l.x) || !isFiniteNumber(l.y));
    if (bad) {
      warnings.push(`Dropped frame ${i}: non-finite landmark coordinate.`);
      return false;
    }
    return true;
  });

  if (valid.length < 3) {
    throw new Error(
      `Only ${valid.length} valid frame(s) after validation; need at least 3.`
    );
  }

  // 2) Sort by time, de-duplicate identical timestamps.
  valid = [...valid].sort((a, b) => a.timestampMs - b.timestampMs);
  const deduped: MediaPipeFrame[] = [];
  for (const f of valid) {
    const last = deduped[deduped.length - 1];
    if (last && last.timestampMs === f.timestampMs) {
      warnings.push(`Merged duplicate timestamp ${f.timestampMs} ms.`);
      continue;
    }
    deduped.push({
      frameIndex: f.frameIndex,
      timestampMs: f.timestampMs,
      landmarks: f.landmarks.map(cloneLandmark),
    });
  }

  // 3) Determine coordinate space.
  let space: CoordinateSpace = options.coordinateSpace ?? 'normalized';
  if (!options.coordinateSpace) {
    let maxCoord = 0;
    for (const f of deduped) {
      for (let i = 0; i < REQUIRED_LANDMARKS; i++) {
        maxCoord = Math.max(maxCoord, Math.abs(f.landmarks[i].x), Math.abs(f.landmarks[i].y));
      }
    }
    space = maxCoord > PIXEL_DETECT_THRESHOLD ? 'pixel' : 'normalized';
  }

  // 4) Normalize pixel coordinates to 0..1.
  if (space === 'pixel') {
    let w = options.imageWidth ?? 0;
    let h = options.imageHeight ?? 0;
    if (w <= 0 || h <= 0) {
      let maxX = 0;
      let maxY = 0;
      for (const f of deduped) {
        for (let i = 0; i < REQUIRED_LANDMARKS; i++) {
          maxX = Math.max(maxX, f.landmarks[i].x);
          maxY = Math.max(maxY, f.landmarks[i].y);
        }
      }
      w = w > 0 ? w : maxX * 1.02 || 1;
      h = h > 0 ? h : maxY * 1.02 || 1;
      warnings.push(
        `Pixel coordinates detected without image size; inferred ${Math.round(
          w
        )}x${Math.round(h)} from data extent.`
      );
    }
    for (const f of deduped) {
      for (const l of f.landmarks) {
        l.x /= w;
        l.y /= h;
        l.z /= w;
      }
    }
  }

  // 5) Orientation correction.
  const mirror = !!options.mirrorHorizontal || options.handedness === 'Left';
  for (const f of deduped) {
    for (const l of f.landmarks) {
      if (mirror) l.x = 1 - l.x;
      if (options.flipVertical) l.y = 1 - l.y;
      l.x = Math.max(0, Math.min(1, l.x));
      l.y = Math.max(0, Math.min(1, l.y));
    }
  }

  // 6) Fill missing frames across time gaps (uneven FPS / dropped frames).
  const dts: number[] = [];
  for (let i = 1; i < deduped.length; i++) {
    dts.push(deduped[i].timestampMs - deduped[i - 1].timestampMs);
  }
  const medianDt = median(dts) || 33;
  let filledFrames = 0;
  const filled: MediaPipeFrame[] = [];
  const doFill = options.fillMissing !== false;
  for (let i = 0; i < deduped.length; i++) {
    filled.push(deduped[i]);
    if (!doFill || i === deduped.length - 1) continue;
    const gap = deduped[i + 1].timestampMs - deduped[i].timestampMs;
    if (gap > medianDt * 1.5) {
      const steps = Math.round(gap / medianDt) - 1;
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const a = deduped[i];
        const b = deduped[i + 1];
        filled.push({
          frameIndex: (a.frameIndex ?? 0) + t,
          timestampMs: a.timestampMs + gap * t,
          landmarks: a.landmarks.map((la, idx) => lerpLandmark(la, b.landmarks[idx], t)),
        });
        filledFrames++;
      }
    }
  }
  if (filledFrames > 0) {
    warnings.push(`Interpolated ${filledFrames} missing frame(s) across time gaps.`);
  }

  // Re-index for a clean, monotonic sequence.
  const frames = filled.map((f, i) => ({ ...f, frameIndex: i }));

  return {
    frames,
    warnings,
    meta: {
      frameCount: frames.length,
      coordinateSpace: space,
      filledFrames,
      estimatedFps: Math.round(1000 / medianDt),
      mirrored: mirror,
    },
  };
}

// ---------------------------------------------------------------------------
// Unified entry point
// ---------------------------------------------------------------------------

function looksLikeRawSamples(arr: unknown[]): boolean {
  return arr.length > 0 && typeof arr[0] === 'object' && arr[0] !== null && 'indexTip' in (arr[0] as object);
}

function looksLikeMediaPipe(arr: unknown[]): boolean {
  return arr.length > 0 && typeof arr[0] === 'object' && arr[0] !== null && 'landmarks' in (arr[0] as object);
}

/** Validate + orient + clamp raw HandFrameSample JSON. */
function importRawSamples(
  arr: HandFrameSample[],
  options: KeypointImportOptions
): KeypointImportResult {
  const warnings: string[] = [];
  const mirror = !!options.mirrorHorizontal || options.handedness === 'Left';
  const clampPt = (p: { x: number; y: number }) => {
    let x = p.x;
    let y = p.y;
    if (mirror) x = 1 - x;
    if (options.flipVertical) y = 1 - y;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  };
  const samples = [...arr]
    .filter((s) => isFiniteNumber(s.timestampMs) && !!s.indexTip)
    .sort((a, b) => a.timestampMs - b.timestampMs)
    .map((s, i) => ({
      ...s,
      frameIndex: i,
      wrist: clampPt(s.wrist),
      indexTip: clampPt(s.indexTip),
      middleTip: clampPt(s.middleTip),
      thumbTip: clampPt(s.thumbTip),
      palmCenter: clampPt(s.palmCenter),
    }));
  if (samples.length < 3) {
    throw new Error(`Only ${samples.length} valid raw sample(s); need at least 3.`);
  }
  const dts: number[] = [];
  for (let i = 1; i < samples.length; i++) dts.push(samples[i].timestampMs - samples[i - 1].timestampMs);
  const medianDt = median(dts) || 33;
  return {
    samples,
    warnings,
    meta: {
      frameCount: samples.length,
      coordinateSpace: 'normalized',
      filledFrames: 0,
      estimatedFps: Math.round(1000 / medianDt),
      mirrored: mirror,
    },
  };
}

/**
 * Import keypoints from a parsed JSON value (MediaPipe frames or raw samples)
 * or from CSV text, returning normalized {@link HandFrameSample}[].
 */
export function importKeypoints(
  source: { json: unknown } | { csv: string },
  options: KeypointImportOptions = {}
): KeypointImportResult {
  let mpFrames: MediaPipeFrame[];

  if ('csv' in source) {
    mpFrames = parseKeypointCsv(source.csv);
  } else {
    const data = source.json;
    if (!Array.isArray(data)) {
      throw new Error('Keypoint JSON must be an array of frames or samples.');
    }
    if (looksLikeRawSamples(data)) {
      return importRawSamples(data as HandFrameSample[], options);
    }
    if (!looksLikeMediaPipe(data)) {
      throw new Error('Unrecognized keypoint JSON: expected MediaPipe frames or HandFrameSample[].');
    }
    mpFrames = data as MediaPipeFrame[];
  }

  const { frames, warnings, meta } = normalizeMediaPipeFrames(mpFrames, options);
  return { samples: mediaPipeFramesToSamples(frames), warnings, meta };
}

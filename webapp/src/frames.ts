/**
 * Turns raw per-frame tracking data (21 hand landmarks + an optional detected
 * phone box) into the pipeline's HandFrameSample[].
 *
 * Two upgrades over the naive "index-tip in full frame" mapping:
 *  1. Phone-relative coordinates: if a phone was detected, the fingertip is
 *     normalized inside the phone's bounding box (so the grid is mapped to the
 *     device, not the whole camera image).
 *  2. Active-finger selection: each frame we pick the fingertip that is most
 *     likely pressing (most extended + closest to the screen), instead of
 *     always the index finger. This is more robust when a different finger
 *     types or only part of the hand is visible.
 */

import { HandFrameSample, Point2D } from '../../src/types/analysis';

export interface PhoneBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface RawFrame {
  timestampMs: number;
  landmarks: Landmark[];
  phone: PhoneBox | null;
}

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

const TIP: Record<FingerName, number> = { thumb: 4, index: 8, middle: 12, ring: 16, pinky: 20 };
const PIP: Record<FingerName, number> = { thumb: 3, index: 6, middle: 10, ring: 14, pinky: 18 };
const WRIST = 0;
const PALM_IDX = [0, 5, 9, 13, 17];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const dist = (a: Landmark | Point2D, b: Landmark | Point2D): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** Pick the fingertip most likely to be pressing in this frame. */
export function pickActiveFinger(lm: Landmark[]): FingerName {
  const wrist = lm[WRIST];
  let best: FingerName = 'index';
  let bestScore = -Infinity;
  (Object.keys(TIP) as FingerName[]).forEach((f) => {
    const tip = lm[TIP[f]];
    const pip = lm[PIP[f]];
    const vis = tip.visibility ?? 1;
    if (vis < 0.3) return;
    const extended = dist(tip, wrist) - dist(pip, wrist); // > 0 when finger is extended
    const zProxy = 0.5 - tip.z * 2; // higher = closer to the screen
    const bias = f === 'index' ? 0.06 : f === 'thumb' ? -0.12 : 0;
    const score = zProxy + Math.max(0, extended) * 0.5 + bias;
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  });
  return best;
}

function centroid(points: Point2D[]): Point2D {
  const n = points.length || 1;
  return {
    x: points.reduce((a, p) => a + p.x, 0) / n,
    y: points.reduce((a, p) => a + p.y, 0) / n,
  };
}

export interface FrameResult {
  sample: HandFrameSample;
  active: FingerName;
}

export function toSample(frame: RawFrame, i: number): FrameResult {
  const lm = frame.landmarks;
  const active = pickActiveFinger(lm);

  const toLocal = (p: Landmark): Point2D => {
    if (frame.phone) {
      return {
        x: clamp01((p.x - frame.phone.x) / Math.max(1e-3, frame.phone.w)),
        y: clamp01((p.y - frame.phone.y) / Math.max(1e-3, frame.phone.h)),
      };
    }
    return { x: clamp01(p.x), y: clamp01(p.y) };
  };

  const tipLm = lm[TIP[active]];
  const sample: HandFrameSample = {
    frameIndex: i,
    timestampMs: frame.timestampMs,
    wrist: toLocal(lm[WRIST]),
    indexTip: toLocal(tipLm),
    middleTip: toLocal(lm[TIP.middle]),
    thumbTip: toLocal(lm[TIP.thumb]),
    palmCenter: centroid(PALM_IDX.map((idx) => toLocal(lm[idx]))),
    zDepthProxy: clamp01(0.5 - tipLm.z * 2),
    occlusionScore: clamp01(
      1 - lm.reduce((a, l) => a + (l.visibility ?? 1), 0) / (lm.length || 1)
    ),
  };
  return { sample, active };
}

export interface SamplesResult {
  samples: HandFrameSample[];
  /** How many frames each finger was the active pointer. */
  activeCounts: Record<FingerName, number>;
  /** Fraction of frames in which a phone was detected. */
  phoneRatio: number;
}

export function framesToSamples(frames: RawFrame[]): SamplesResult {
  const activeCounts: Record<FingerName, number> = {
    thumb: 0,
    index: 0,
    middle: 0,
    ring: 0,
    pinky: 0,
  };
  let withPhone = 0;
  const samples = frames.map((f, i) => {
    const { sample, active } = toSample(f, i);
    activeCounts[active]++;
    if (f.phone) withPhone++;
    return sample;
  });
  return { samples, activeCounts, phoneRatio: frames.length ? withPhone / frames.length : 0 };
}

export function dominantFinger(counts: Record<FingerName, number>): FingerName {
  return (Object.keys(counts) as FingerName[]).reduce((a, b) => (counts[b] > counts[a] ? b : a), 'index');
}

export function fingerLabel(f: FingerName): string {
  return { thumb: 'hüvelyk', index: 'mutató', middle: 'középső', ring: 'gyűrűs', pinky: 'kisujj' }[f];
}

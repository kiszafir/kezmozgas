/**
 * Generates reproducible MediaPipe Hand Landmarker-style keypoint exports that
 * the app's `MediaPipeKeypointAdapter` can load ("Load keypoints…" button):
 *
 *   assets/sample-keypoints/mediapipe-hand-pin-1593.json    (PIN_4  -> "1593")
 *   assets/sample-keypoints/mediapipe-hand-pattern-1397.json (PATTERN_3X3)
 *
 * The index fingertip (landmark 8) follows a trajectory over the relevant grid:
 *   - PIN: discrete taps (approach + dwell) over the numeric keypad.
 *   - Pattern: continuous contact that slows at the corner nodes 1-3-9-7; the
 *     mid-edge nodes 2, 6, 8 are passed through and later inferred by the
 *     pattern analyzer, giving the full path 1-2-3-6-9-8-7.
 *
 * Run (no dependencies):  node scripts/generate-sample-keypoints.mjs
 *
 * MediaPipe z convention: more negative = closer to the camera. The adapter
 * maps it as zDepthProxy = clamp(0.5 - z*2), so this script inverts that to
 * turn a desired depth proxy back into a landmark z value.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(HERE, '..', 'assets', 'sample-keypoints');

const NUMERIC_LAYOUT = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['*', '0', '#'],
];

function numericKeyCenter(key) {
  for (let r = 0; r < NUMERIC_LAYOUT.length; r++) {
    for (let c = 0; c < NUMERIC_LAYOUT[r].length; c++) {
      if (NUMERIC_LAYOUT[r][c] === key) {
        return { x: (c + 0.5) / 3, y: (r + 0.5) / 4 };
      }
    }
  }
  throw new Error(`Unknown key: ${key}`);
}

function patternNodeCenter(node) {
  const idx = node - 1;
  const row = Math.floor(idx / 3);
  const col = idx % 3;
  return { x: (col + 0.5) / 3, y: (row + 0.5) / 3 };
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const zForDepthProxy = (proxy) => (0.5 - proxy) / 2;

/** Deterministic pseudo-noise (no RNG) so samples stay fully reproducible. */
const noise = (frame, channel, amp) =>
  amp === 0
    ? 0
    : amp *
      (Math.sin(frame * 1.7 + channel * 2.3) * 0.6 +
        Math.sin(frame * 0.53 + channel * 5.1) * 0.4);

// Per-landmark (dx, dy) offsets from the index fingertip for a plausible pose.
// Only indices 0,4,5,8,9,12,13,17 are read by the adapter; the rest add realism.
const LANDMARK_OFFSETS = [
  [-0.02, 0.22], // 0  wrist
  [-0.05, 0.18], // 1  thumb cmc
  [-0.07, 0.13], // 2  thumb mcp
  [-0.08, 0.09], // 3  thumb ip
  [-0.08, 0.06], // 4  thumb tip
  [0.0, 0.1], //    5  index mcp
  [0.0, 0.06], //   6  index pip
  [0.0, 0.03], //   7  index dip
  [0.0, 0.0], //    8  index tip (trajectory point)
  [0.04, 0.11], //  9  middle mcp
  [0.045, 0.07], // 10 middle pip
  [0.05, 0.04], //  11 middle dip
  [0.05, 0.02], //  12 middle tip
  [0.08, 0.12], //  13 ring mcp
  [0.085, 0.08], // 14 ring pip
  [0.09, 0.05], //  15 ring dip
  [0.09, 0.03], //  16 ring tip
  [0.11, 0.14], //  17 pinky mcp
  [0.115, 0.1], //  18 pinky pip
  [0.12, 0.07], //  19 pinky dip
  [0.12, 0.05], //  20 pinky tip
];

const DT_MS = 33;

/**
 * Build the index-fingertip trajectory (position + depth proxy per frame).
 * The finger starts already resting on the first target so that first dwell is
 * the opening touch/vertex (avoids a false touch from the zero-velocity frame).
 */
function buildTip(targets, opts) {
  const { approachFrames, dwellFrames, travelZ, dwellZ, noiseAmp = 0 } = opts;
  const tip = [];
  let prev = targets[0];
  for (let ti = 0; ti < targets.length; ti++) {
    const target = targets[ti];
    if (ti > 0) {
      for (let a = 1; a <= approachFrames; a++) {
        const t = ease(a / approachFrames);
        const f = tip.length;
        tip.push({
          x: lerp(prev.x, target.x, t) + noise(f, 0, noiseAmp),
          y: lerp(prev.y, target.y, t) + noise(f, 1, noiseAmp),
          zProxy: lerp(travelZ, dwellZ, t),
        });
      }
    }
    for (let d = 0; d < dwellFrames; d++) {
      const f = tip.length;
      // Reduced jitter while dwelling, so presses stay distinguishable.
      tip.push({
        x: target.x + noise(f, 2, noiseAmp * 0.4),
        y: target.y + noise(f, 3, noiseAmp * 0.4),
        zProxy: dwellZ,
      });
    }
    prev = target;
  }
  return tip;
}

/** Turn a fingertip trajectory into MediaPipe-style frames (21 landmarks each). */
function toMediaPipeFrames(tip, visibility) {
  return tip.map((pt, i) => ({
    frameIndex: i,
    timestampMs: i * DT_MS,
    landmarks: LANDMARK_OFFSETS.map((off, idx) => ({
      x: Number(clamp01(pt.x + off[0]).toFixed(5)),
      y: Number(clamp01(pt.y + off[1]).toFixed(5)),
      // Only the index-tip z carries the press depth; others stay near plane.
      z: Number((idx === 8 ? zForDepthProxy(pt.zProxy) : 0).toFixed(5)),
      visibility,
    })),
  }));
}

function writeSample(fileName, tip, label, visibility = 1) {
  const frames = toMediaPipeFrames(tip, visibility);
  const outFile = join(OUT_DIR, fileName);
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(outFile, JSON.stringify(frames, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${frames.length} frames (${label}) -> ${outFile}`);
}

// --- PIN_4 sample: discrete taps "1593" -------------------------------------
const PIN = '1593';
const pinTip = buildTip(PIN.split('').map(numericKeyCenter), {
  approachFrames: 6,
  dwellFrames: 6,
  travelZ: 0.3,
  dwellZ: 0.85,
});
writeSample('mediapipe-hand-pin-1593.json', pinTip, `PIN "${PIN}"`);

// --- PIN_6 sample: discrete taps "148290" -----------------------------------
const PIN6 = '148290';
const pin6Tip = buildTip(PIN6.split('').map(numericKeyCenter), {
  approachFrames: 6,
  dwellFrames: 6,
  travelZ: 0.3,
  dwellZ: 0.85,
});
writeSample('mediapipe-hand-pin-148290.json', pin6Tip, `PIN "${PIN6}"`);

// --- Noisy / partially-occluded PIN_6 sample --------------------------------
// Same "148290" taps, with deterministic jitter and reduced landmark
// visibility. Recommended config: occlusionWeight 0.6, minTouchConfidence 0.25.
const pin6NoisyTip = buildTip(PIN6.split('').map(numericKeyCenter), {
  approachFrames: 6,
  dwellFrames: 6,
  travelZ: 0.3,
  dwellZ: 0.85,
  noiseAmp: 0.01,
});
writeSample('mediapipe-hand-pin-148290-noisy.json', pin6NoisyTip, `noisy PIN "${PIN6}"`, 0.6);

// --- PATTERN_3X3 sample: corners 1-3-9-7 (full path 1-2-3-6-9-8-7) ----------
const PATTERN_VERTICES = [1, 3, 9, 7];
const patternTip = buildTip(PATTERN_VERTICES.map(patternNodeCenter), {
  // Continuous contact: z stays high, slowing only at the corners.
  approachFrames: 7,
  dwellFrames: 4,
  travelZ: 0.78,
  dwellZ: 0.85,
});
writeSample(
  'mediapipe-hand-pattern-1397.json',
  patternTip,
  `pattern corners ${PATTERN_VERTICES.join('-')}`
);

// --- Noisy / partially-occluded PATTERN_3X3 sample --------------------------
// Same 1-3-9-7 corners, but with deterministic tracking jitter and reduced
// landmark visibility (-> higher reported occlusionScore). Recommended config:
// occlusionWeight 0.6, minTouchConfidence 0.25. Still recovers 1-2-3-6-9-8-7.
const noisyPatternTip = buildTip(PATTERN_VERTICES.map(patternNodeCenter), {
  approachFrames: 7,
  dwellFrames: 5,
  travelZ: 0.76,
  dwellZ: 0.85,
  noiseAmp: 0.01,
});
writeSample(
  'mediapipe-hand-pattern-1397-noisy.json',
  noisyPatternTip,
  `noisy pattern corners ${PATTERN_VERTICES.join('-')}`,
  0.6
);

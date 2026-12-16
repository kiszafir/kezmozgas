/**
 * Robustness benchmark: runs a set of synthetically distorted recordings
 * (tilt, mirror, tracking noise, partial keypoint dropout, fast same-key double
 * taps, elongated 3x3 arcs) through the full pipeline and measures Top-1 and
 * Top-5 hit rates. Acts both as a regression guard and as the evidence behind
 * the threshold tuning documented in the README.
 */

import { analyze } from '../src/pipeline/analyzerEngine';
import {
  applyViewpointTransform,
  getNumericKeyCenter,
  getPatternNodeCenter,
} from '../src/constants/keypadGrid';
import { HandFrameSample, InputMode, Point2D, ViewpointConfig } from '../src/types/analysis';

const ease = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const noise = (f: number, c: number, amp: number): number =>
  amp === 0 ? 0 : amp * (Math.sin(f * 1.7 + c * 2.3) * 0.6 + Math.sin(f * 0.53 + c * 5.1) * 0.4);

interface BuildOpts {
  approach?: number;
  dwell?: number;
  travelZ?: number;
  dwellZ?: number;
  liftZ?: number;
  noiseAmp?: number;
  curve?: number;
  occlusion?: number;
  dropEvery?: number;
  dt?: number;
}

/** Build an observed recording that visits canonical targets with dwells. */
function build(canonTargets: Point2D[], config: ViewpointConfig, o: BuildOpts = {}): HandFrameSample[] {
  const approach = o.approach ?? 6;
  const dwell = o.dwell ?? 6;
  const travelZ = o.travelZ ?? 0.3;
  const dwellZ = o.dwellZ ?? 0.85;
  const liftZ = o.liftZ ?? 0.22;
  const noiseAmp = o.noiseAmp ?? 0;
  const curve = o.curve ?? 0;
  const occ = o.occlusion ?? 0.1;
  const dt = o.dt ?? 33;

  const raw: Array<{ p: Point2D; z: number }> = [];
  for (let i = 0; i < canonTargets.length; i++) {
    const target = canonTargets[i];
    if (i > 0) {
      const prev = canonTargets[i - 1];
      const same = Math.hypot(target.x - prev.x, target.y - prev.y) < 1e-6;
      if (same) {
        // Fast double tap on the same key: lift the finger (z dips, moves up)
        // then press again, producing a clear separating motion.
        const way: Point2D = { x: prev.x, y: Math.max(0, prev.y - 0.08) };
        for (let a = 1; a <= approach; a++) {
          const t = a / approach;
          const firstHalf = t < 0.5;
          const h = firstHalf ? t / 0.5 : (t - 0.5) / 0.5;
          const from = firstHalf ? prev : way;
          const to = firstHalf ? way : target;
          raw.push({
            p: { x: lerp(from.x, to.x, h), y: lerp(from.y, to.y, h) },
            z: firstHalf ? lerp(dwellZ, liftZ, h) : lerp(liftZ, dwellZ, h),
          });
        }
      } else {
        for (let a = 1; a <= approach; a++) {
          const t = ease(a / approach);
          let x = lerp(prev.x, target.x, t);
          let y = lerp(prev.y, target.y, t);
          if (curve) {
            const dx = target.x - prev.x;
            const dy = target.y - prev.y;
            const len = Math.hypot(dx, dy) || 1;
            const bump = Math.sin(Math.PI * t) * curve;
            x += (-dy / len) * bump;
            y += (dx / len) * bump;
          }
          raw.push({ p: { x, y }, z: lerp(travelZ, dwellZ, t) });
        }
      }
    }
    for (let d = 0; d < dwell; d++) raw.push({ p: { x: target.x, y: target.y }, z: dwellZ });
  }

  let samples: HandFrameSample[] = raw.map((r, i) => {
    const obs = applyViewpointTransform(r.p, config);
    const ix = clamp01(obs.x + noise(i, 0, noiseAmp));
    const iy = clamp01(obs.y + noise(i, 1, noiseAmp));
    return {
      frameIndex: i,
      timestampMs: i * dt,
      wrist: { x: clamp01(ix - 0.02), y: clamp01(iy + 0.22) },
      indexTip: { x: ix, y: iy },
      middleTip: { x: clamp01(ix + 0.03), y: iy },
      thumbTip: { x: clamp01(ix - 0.06), y: clamp01(iy + 0.05) },
      palmCenter: { x: clamp01(ix - 0.02), y: clamp01(iy + 0.12) },
      zDepthProxy: r.z,
      occlusionScore: occ,
    };
  });

  if (o.dropEvery && o.dropEvery > 1) {
    samples = samples
      .filter((_, i) => i === 0 || i % o.dropEvery! !== 0)
      .map((s, i) => ({ ...s, frameIndex: i }));
  }
  return samples;
}

function cfg(p: Partial<ViewpointConfig> = {}): ViewpointConfig {
  return {
    mirrorHorizontal: false,
    tiltAngleDeg: 0,
    occlusionWeight: 0.2,
    minTouchConfidence: 0.3,
    topK: 10,
    ...p,
  };
}

const num = (s: string): Point2D[] => s.split('').map(getNumericKeyCenter);
const pat = (v: number[]): Point2D[] => v.map(getPatternNodeCenter);

interface BenchCase {
  id: string;
  mode: InputMode;
  config: ViewpointConfig;
  groundTruth: string;
  samples: HandFrameSample[];
}

const CASES: BenchCase[] = [
  { id: 'pin4-clean', mode: 'PIN_4', config: cfg(), groundTruth: '1593', samples: build(num('1593'), cfg()) },
  { id: 'pin4-tilt20', mode: 'PIN_4', config: cfg({ tiltAngleDeg: 20 }), groundTruth: '2846', samples: build(num('2846'), cfg({ tiltAngleDeg: 20 })) },
  { id: 'pin4-mirror', mode: 'PIN_4', config: cfg({ mirrorHorizontal: true }), groundTruth: '7391', samples: build(num('7391'), cfg({ mirrorHorizontal: true })) },
  { id: 'pin4-noise', mode: 'PIN_4', config: cfg(), groundTruth: '4820', samples: build(num('4820'), cfg(), { noiseAmp: 0.012 }) },
  { id: 'pin4-occlusion', mode: 'PIN_4', config: cfg({ occlusionWeight: 0.7, minTouchConfidence: 0.25 }), groundTruth: '1593', samples: build(num('1593'), cfg({ occlusionWeight: 0.7 }), { noiseAmp: 0.01, occlusion: 0.6 }) },
  { id: 'pin4-double-tap', mode: 'PIN_4', config: cfg(), groundTruth: '1151', samples: build(num('1151'), cfg()) },
  { id: 'pin4-dropout', mode: 'PIN_4', config: cfg(), groundTruth: '9513', samples: build(num('9513'), cfg(), { dropEvery: 6 }) },
  { id: 'pin4-combo', mode: 'PIN_4', config: cfg({ tiltAngleDeg: 15, mirrorHorizontal: true, occlusionWeight: 0.5, minTouchConfidence: 0.25 }), groundTruth: '2580', samples: build(num('2580'), cfg({ tiltAngleDeg: 15, mirrorHorizontal: true }), { noiseAmp: 0.008 }) },
  { id: 'pin6-clean', mode: 'PIN_6', config: cfg(), groundTruth: '148290', samples: build(num('148290'), cfg()) },
  { id: 'pin6-noise', mode: 'PIN_6', config: cfg({ occlusionWeight: 0.5, minTouchConfidence: 0.25 }), groundTruth: '246813', samples: build(num('246813'), cfg(), { noiseAmp: 0.01, occlusion: 0.5 }) },
  { id: 'pat-clean', mode: 'PATTERN_3X3', config: cfg(), groundTruth: '1-2-3-6-9-8-7', samples: build(pat([1, 3, 9, 7]), cfg(), { approach: 7, dwell: 4, travelZ: 0.78, dwellZ: 0.82 }) },
  { id: 'pat-arcs', mode: 'PATTERN_3X3', config: cfg(), groundTruth: '1-2-3-6-9-8-7', samples: build(pat([1, 3, 9, 7]), cfg(), { approach: 8, dwell: 4, travelZ: 0.78, dwellZ: 0.82, curve: 0.05 }) },
  { id: 'pat-tilt-arcs', mode: 'PATTERN_3X3', config: cfg({ tiltAngleDeg: 15 }), groundTruth: '3-2-1-4-7-8-9', samples: build(pat([3, 1, 7, 9]), cfg({ tiltAngleDeg: 15 }), { approach: 8, dwell: 4, travelZ: 0.78, dwellZ: 0.82, curve: 0.04 }) },
  { id: 'pat-noise', mode: 'PATTERN_3X3', config: cfg({ occlusionWeight: 0.5, minTouchConfidence: 0.25 }), groundTruth: '7-4-1-2-3-6-9', samples: build(pat([7, 1, 3, 9]), cfg(), { approach: 7, dwell: 4, travelZ: 0.78, dwellZ: 0.82, noiseAmp: 0.009, occlusion: 0.5 }) },
];

function topList(c: BenchCase): string[] {
  const report = analyze(c.samples, c.config, c.mode);
  return c.mode === 'PATTERN_3X3'
    ? report.patternCandidates.map((p) => p.patternString)
    : report.sequenceCandidates.map((s) => s.sequence);
}

describe('robustness benchmark', () => {
  const results = CASES.map((c) => {
    const list = topList(c);
    const top1 = list[0] === c.groundTruth;
    const top5 = list.slice(0, 5).includes(c.groundTruth);
    return { id: c.id, top1, top5, got: list[0] ?? '(none)', gt: c.groundTruth };
  });

  const top1Rate = results.filter((r) => r.top1).length / results.length;
  const top5Rate = results.filter((r) => r.top5).length / results.length;

  it('reports per-case results and aggregate hit rates', () => {
    // eslint-disable-next-line no-console
    console.log('\nRobustness benchmark (%d cases):', results.length);
    for (const r of results) {
      // eslint-disable-next-line no-console
      console.log(
        '  %s  top1=%s top5=%s  got=%s gt=%s',
        r.id.padEnd(16),
        r.top1 ? '✓' : '✗',
        r.top5 ? '✓' : '✗',
        r.got,
        r.gt
      );
    }
    // eslint-disable-next-line no-console
    console.log(
      'Top-1 = %s%%   Top-5 = %s%%\n',
      (top1Rate * 100).toFixed(0),
      (top5Rate * 100).toFixed(0)
    );
    expect(results.length).toBeGreaterThanOrEqual(14);
  });

  it('meets the Top-1 hit-rate target', () => {
    expect(top1Rate).toBeGreaterThanOrEqual(0.75);
  });

  it('meets the Top-5 hit-rate target', () => {
    expect(top5Rate).toBeGreaterThanOrEqual(0.9);
  });
});

import { computeKinematics } from '../src/pipeline/kinematics';
import { detectTouches, MERGE_WINDOW_MS } from '../src/pipeline/touchDetector';
import { KinematicsSample, Point2D, ViewpointConfig } from '../src/types/analysis';
import { getSyntheticCase } from '../src/simulation/syntheticCases';

const BASE_CONFIG: ViewpointConfig = {
  mirrorHorizontal: false,
  tiltAngleDeg: 0,
  occlusionWeight: 0.2,
  minTouchConfidence: 0.3,
  topK: 10,
};

function kinSample(
  timestampMs: number,
  pos: Point2D,
  speed: number,
  z: number
): KinematicsSample {
  return {
    timestampMs,
    pos,
    vx: speed,
    vy: 0,
    speed,
    accel: 0,
    headingDeg: 0,
    turnAngleDeg: 0,
    zDepthProxy: z,
  };
}

describe('detectTouches', () => {
  it('detects exactly 4 dwell events for a clean 4-digit PIN recording', () => {
    const c = getSyntheticCase('case1-pin4')!;
    const kin = computeKinematics(c.samples);
    const result = detectTouches(kin, c.config, 4);

    expect(result.touches).toHaveLength(4);
    expect(result.warnings).toHaveLength(0);
  });

  it('every detected touch clears the confidence gate and reports SPEED_MINIMUM', () => {
    const c = getSyntheticCase('case1-pin4')!;
    const kin = computeKinematics(c.samples);
    const { touches } = detectTouches(kin, c.config, 4);

    for (const t of touches) {
      expect(t.confidence).toBeGreaterThanOrEqual(c.config.minTouchConfidence);
      expect(t.triggers).toContain('SPEED_MINIMUM');
      expect(t.peakTimeMs).toBeGreaterThanOrEqual(t.startTimeMs);
      expect(t.peakTimeMs).toBeLessThanOrEqual(t.endTimeMs);
    }
    // Touches must be ordered chronologically.
    const times = touches.map((t) => t.peakTimeMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('merges two dwell clusters whose peaks fall within 120 ms into one touch', () => {
    const p1: Point2D = { x: 0.2, y: 0.2 };
    const p2: Point2D = { x: 0.25, y: 0.25 };
    // Two slow clusters (speed 0) separated by one fast frame (speed 10).
    const kin: KinematicsSample[] = [
      kinSample(0, p1, 10, 0.3),
      kinSample(33, p1, 0, 0.9),
      kinSample(66, p1, 0, 0.9),
      kinSample(99, { x: 0.22, y: 0.22 }, 10, 0.3),
      kinSample(132, p2, 0, 0.9),
      kinSample(165, p2, 0, 0.9),
      kinSample(198, { x: 0.3, y: 0.3 }, 10, 0.3),
    ];
    const peakGap = 132 - 33;
    expect(peakGap).toBeLessThan(MERGE_WINDOW_MS);

    const result = detectTouches(kin, { ...BASE_CONFIG, minTouchConfidence: 0.1 });
    expect(result.touches).toHaveLength(1);
  });

  it('warns when the detected count differs from the expected step count', () => {
    const c = getSyntheticCase('case1-pin4')!; // 4 real touches
    const kin = computeKinematics(c.samples);
    const result = detectTouches(kin, c.config, 6);

    expect(result.touches).toHaveLength(4);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toMatch(/expected 6/);
  });

  it('reports a warning and no touches when given too few samples', () => {
    const kin: KinematicsSample[] = [kinSample(0, { x: 0.5, y: 0.5 }, 0, 0.5)];
    const result = detectTouches(kin, BASE_CONFIG, 4);
    expect(result.touches).toHaveLength(0);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});

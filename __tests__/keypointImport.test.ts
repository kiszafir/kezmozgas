import {
  importKeypoints,
  parseKeypointCsv,
  normalizeMediaPipeFrames,
} from '../src/adapters/keypointImport';
import { MediaPipeFrame, MediaPipeLandmark } from '../src/adapters/handTrackerAdapter';

/** 21 landmarks all placed at (x, y); index 8 (index tip) carries z. */
function landmarks(x: number, y: number, vis = 1, z = 0): MediaPipeLandmark[] {
  const arr: MediaPipeLandmark[] = [];
  for (let i = 0; i < 21; i++) arr.push({ x, y, z: 0, visibility: vis });
  arr[8] = { x, y, z, visibility: vis };
  return arr;
}

function frame(timestampMs: number, x: number, y: number, vis = 1): MediaPipeFrame {
  return { frameIndex: Math.round(timestampMs / 33), timestampMs, landmarks: landmarks(x, y, vis) };
}

describe('normalizeMediaPipeFrames', () => {
  it('passes through already-normalized coordinates', () => {
    const { frames, meta } = normalizeMediaPipeFrames([
      frame(0, 0.2, 0.3),
      frame(33, 0.5, 0.5),
      frame(66, 0.8, 0.7),
    ]);
    expect(meta.coordinateSpace).toBe('normalized');
    expect(frames).toHaveLength(3);
    expect(frames[1].landmarks[8].x).toBeCloseTo(0.5, 5);
  });

  it('normalizes pixel coordinates using an explicit image size', () => {
    const result = normalizeMediaPipeFrames(
      [frame(0, 500, 1000), frame(33, 250, 500), frame(66, 750, 1500)],
      { imageWidth: 1000, imageHeight: 2000 }
    );
    expect(result.meta.coordinateSpace).toBe('pixel');
    expect(result.frames[0].landmarks[8].x).toBeCloseTo(0.5, 5);
    expect(result.frames[0].landmarks[8].y).toBeCloseTo(0.5, 5);
  });

  it('auto-detects pixel coordinates and infers size with a warning', () => {
    const result = normalizeMediaPipeFrames([
      frame(0, 540, 960),
      frame(33, 100, 200),
      frame(66, 1000, 1800),
    ]);
    expect(result.meta.coordinateSpace).toBe('pixel');
    expect(result.warnings.some((w) => /inferred/i.test(w))).toBe(true);
    for (const f of result.frames) {
      expect(f.landmarks[8].x).toBeGreaterThanOrEqual(0);
      expect(f.landmarks[8].x).toBeLessThanOrEqual(1);
    }
  });

  it('mirrors horizontally and reports it', () => {
    const result = normalizeMediaPipeFrames(
      [frame(0, 0.2, 0.3), frame(33, 0.3, 0.3), frame(66, 0.4, 0.3)],
      { mirrorHorizontal: true }
    );
    expect(result.meta.mirrored).toBe(true);
    expect(result.frames[0].landmarks[8].x).toBeCloseTo(0.8, 5);
  });

  it("treats handedness 'Left' as a mirror", () => {
    const result = normalizeMediaPipeFrames(
      [frame(0, 0.2, 0.3), frame(33, 0.3, 0.3), frame(66, 0.4, 0.3)],
      { handedness: 'Left' }
    );
    expect(result.meta.mirrored).toBe(true);
    expect(result.frames[0].landmarks[8].x).toBeCloseTo(0.8, 5);
  });

  it('fills missing frames across a time gap', () => {
    const result = normalizeMediaPipeFrames([
      frame(0, 0.2, 0.2),
      frame(33, 0.3, 0.3),
      frame(66, 0.4, 0.4),
      frame(99, 0.5, 0.5),
      frame(231, 0.6, 0.6), // gap of 132 ms (~3x the 33 ms cadence)
    ]);
    expect(result.meta.filledFrames).toBeGreaterThanOrEqual(1);
    expect(result.warnings.some((w) => /interpolated/i.test(w))).toBe(true);
    expect(result.frames.length).toBeGreaterThan(5);
  });

  it('throws when too few valid frames remain', () => {
    const bad: MediaPipeFrame = { timestampMs: 0, landmarks: [{ x: 0, y: 0, z: 0 }] };
    expect(() => normalizeMediaPipeFrames([bad, bad])).toThrow();
  });
});

describe('parseKeypointCsv', () => {
  function buildCsv(tips: Array<{ ts: number; x: number; y: number }>): string {
    const lines = ['timestampMs,landmark,x,y,z,visibility'];
    for (const t of tips) {
      for (let i = 0; i < 21; i++) lines.push(`${t.ts},${i},${t.x},${t.y},0,1`);
    }
    return lines.join('\n');
  }

  it('parses a long-format CSV into frames with 21 landmarks', () => {
    const csv = buildCsv([
      { ts: 0, x: 0.2, y: 0.2 },
      { ts: 33, x: 0.5, y: 0.5 },
      { ts: 66, x: 0.8, y: 0.8 },
    ]);
    const frames = parseKeypointCsv(csv);
    expect(frames).toHaveLength(3);
    expect(frames[0].landmarks).toHaveLength(21);
    expect(frames[1].landmarks[8].x).toBeCloseTo(0.5, 5);
  });

  it('throws when required columns are missing', () => {
    expect(() => parseKeypointCsv('a,b,c\n1,2,3')).toThrow();
  });
});

describe('importKeypoints', () => {
  it('imports MediaPipe JSON into normalized samples', () => {
    const result = importKeypoints({
      json: [frame(0, 0.2, 0.3), frame(33, 0.5, 0.5), frame(66, 0.8, 0.7)],
    });
    expect(result.samples).toHaveLength(3);
    expect(result.samples[1].indexTip.x).toBeCloseTo(0.5, 5);
  });

  it('imports CSV text into normalized samples', () => {
    const lines = ['timestampMs,landmark,x,y,z,visibility'];
    for (const ts of [0, 33, 66]) {
      for (let i = 0; i < 21; i++) lines.push(`${ts},${i},0.5,0.5,0,1`);
    }
    const result = importKeypoints({ csv: lines.join('\n') });
    expect(result.samples).toHaveLength(3);
    expect(result.meta.estimatedFps).toBe(30);
  });

  it('imports raw HandFrameSample JSON and applies orientation', () => {
    const raw = [0, 33, 66].map((timestampMs, i) => ({
      frameIndex: i,
      timestampMs,
      wrist: { x: 0.2, y: 0.7 },
      indexTip: { x: 0.2, y: 0.3 },
      middleTip: { x: 0.25, y: 0.3 },
      thumbTip: { x: 0.15, y: 0.4 },
      palmCenter: { x: 0.2, y: 0.5 },
      zDepthProxy: 0.5,
      occlusionScore: 0.1,
    }));
    const result = importKeypoints({ json: raw }, { mirrorHorizontal: true });
    expect(result.samples).toHaveLength(3);
    expect(result.meta.mirrored).toBe(true);
    expect(result.samples[0].indexTip.x).toBeCloseTo(0.8, 5);
  });

  it('rejects unrecognized JSON', () => {
    expect(() => importKeypoints({ json: [{ foo: 1 }] })).toThrow();
  });
});

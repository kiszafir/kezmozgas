import { analyzePattern, expandPath } from '../src/pipeline/patternAnalyzer';
import { analyze } from '../src/pipeline/analyzerEngine';
import { getIntermediateNode } from '../src/constants/keypadGrid';
import {
  TouchCandidateEvent,
  ViewpointConfig,
  ZoneWeight,
} from '../src/types/analysis';
import { getSyntheticCase } from '../src/simulation/syntheticCases';

const CONFIG: ViewpointConfig = {
  mirrorHorizontal: false,
  tiltAngleDeg: 0,
  occlusionWeight: 0.2,
  minTouchConfidence: 0.3,
  topK: 10,
};

/** Build a pattern vertex whose node distribution is dominated by `topNode`. */
function makeVertex(
  id: string,
  startTimeMs: number,
  topNode: number,
  secondNode: number
): TouchCandidateEvent {
  const zoneWeights: ZoneWeight[] = [
    { key: String(topNode), weight: 0.75, distance: 0.01 },
    { key: String(secondNode), weight: 0.25, distance: 0.1 },
  ];
  return {
    id,
    startTimeMs,
    endTimeMs: startTimeMs + 40,
    peakTimeMs: startTimeMs + 20,
    position: { x: 0.5, y: 0.5 },
    confidence: 0.9,
    triggers: ['SPEED_MINIMUM', 'DIRECTION_REVERSAL'],
    zoneWeights,
  };
}

describe('getIntermediateNode', () => {
  it('returns the crossed node for collinear pairs', () => {
    expect(getIntermediateNode(1, 3)).toBe(2);
    expect(getIntermediateNode(7, 9)).toBe(8);
    expect(getIntermediateNode(1, 7)).toBe(4);
    expect(getIntermediateNode(3, 9)).toBe(6);
    expect(getIntermediateNode(1, 9)).toBe(5);
    expect(getIntermediateNode(3, 7)).toBe(5);
    expect(getIntermediateNode(2, 8)).toBe(5);
    expect(getIntermediateNode(4, 6)).toBe(5);
    // Reversed forms behave the same.
    expect(getIntermediateNode(3, 1)).toBe(2);
    expect(getIntermediateNode(9, 1)).toBe(5);
  });

  it('returns null for adjacent or non-crossing pairs', () => {
    expect(getIntermediateNode(1, 2)).toBeNull();
    expect(getIntermediateNode(1, 5)).toBeNull(); // adjacent diagonal
    expect(getIntermediateNode(2, 4)).toBeNull(); // knight-ish, no node between
    expect(getIntermediateNode(5, 5)).toBeNull();
  });
});

describe('expandPath', () => {
  it('inserts inferred intermediates along straight segments', () => {
    const res = expandPath([1, 3, 9, 7]);
    expect(res).not.toBeNull();
    expect(res!.path).toEqual([1, 2, 3, 6, 9, 8, 7]);
    expect(res!.inferred).toEqual([2, 6, 8]);
  });

  it('does not re-register an intermediate that was already visited', () => {
    // 2 -> 8 crosses 5; then 8 -> ... would not re-add 5.
    const res = expandPath([2, 8, 9]);
    expect(res).not.toBeNull();
    expect(res!.path).toEqual([2, 5, 8, 9]);
    expect(res!.inferred).toEqual([5]);
  });

  it('rejects a path that would repeat a node', () => {
    // 1 -> 3 (adds 2) -> back toward 1 would revisit 1 => invalid.
    expect(expandPath([1, 3, 1])).toBeNull();
  });
});

describe('analyzePattern', () => {
  it('reconstructs the full pattern path with inferred intermediates', () => {
    const vertices = [
      makeVertex('v0', 0, 1, 2),
      makeVertex('v1', 120, 3, 2),
      makeVertex('v2', 240, 9, 6),
      makeVertex('v3', 360, 7, 8),
    ];
    const candidates = analyzePattern(vertices, CONFIG);

    expect(candidates.length).toBeGreaterThan(0);
    const top = candidates[0];
    expect(top.nodes).toEqual([1, 2, 3, 6, 9, 8, 7]);
    expect(top.patternString).toBe('1-2-3-6-9-8-7');
    expect(top.inferredIntermediates).toEqual([2, 6, 8]);
    expect(top.nodes.length).toBeGreaterThanOrEqual(4);

    // No candidate may repeat a node, and probabilities are normalized.
    for (const c of candidates) {
      expect(new Set(c.nodes).size).toBe(c.nodes.length);
    }
    const sum = candidates.reduce((a, c) => a + c.probability, 0);
    expect(sum).toBeCloseTo(1, 5);
  });

  it('recovers the ground-truth pattern end-to-end from a synthetic recording', () => {
    const c = getSyntheticCase('case3-pattern')!;
    const report = analyze(c.samples, c.config, c.mode);
    expect(report.patternCandidates.length).toBeGreaterThan(0);
    const top = report.patternCandidates[0];
    expect(top.nodes[0]).toBe(1);
    expect(top.nodes[top.nodes.length - 1]).toBe(7);
    expect(top.nodes).toEqual(expect.arrayContaining([2, 6, 8]));
  });
});

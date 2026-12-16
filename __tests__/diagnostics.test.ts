import { analyze } from '../src/pipeline/analyzerEngine';
import { computeDiagnostics } from '../src/pipeline/diagnostics';
import { getSyntheticCase } from '../src/simulation/syntheticCases';

describe('computeDiagnostics', () => {
  it('produces one diagnostic per touch with values in range', () => {
    const c = getSyntheticCase('case1-pin4')!;
    const report = analyze(c.samples, c.config, c.mode);
    const d = report.diagnostics;

    expect(d.perTouch).toHaveLength(report.touches.length);
    expect(d.worstStep).toBeGreaterThanOrEqual(1);
    expect(d.worstStep).toBeLessThanOrEqual(report.touches.length);
    expect(d.notes.length).toBeGreaterThan(0);

    for (const t of d.perTouch) {
      for (const v of [t.zoneEntropy, t.topZoneMargin, t.occlusionRisk, t.uncertainty]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('reports higher occlusion risk for the occluded case than the clean one', () => {
    const clean = getSyntheticCase('case1-pin4')!;
    const noisy = getSyntheticCase('case4-noisy')!;
    const cleanReport = analyze(clean.samples, clean.config, clean.mode);
    const noisyReport = analyze(noisy.samples, noisy.config, noisy.mode);
    expect(noisyReport.diagnostics.meanOcclusionRisk).toBeGreaterThan(
      cleanReport.diagnostics.meanOcclusionRisk
    );
  });

  it('returns an empty, safe result when there are no touches', () => {
    const d = computeDiagnostics([], []);
    expect(d.perTouch).toHaveLength(0);
    expect(d.worstStep).toBe(-1);
    expect(d.meanZoneEntropy).toBe(0);
  });
});

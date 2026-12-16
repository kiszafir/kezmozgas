import { BUNDLED_SAMPLES } from '../src/simulation/bundledSamples';
import { analyze } from '../src/pipeline/analyzerEngine';

/**
 * Guards that every committed MediaPipe sample asset, loaded through the same
 * code path the app uses (import -> mediaPipeFramesToSamples -> analyze),
 * reproduces its documented expected result.
 */
describe('bundled MediaPipe samples', () => {
  it('exposes the expected set of one-tap samples', () => {
    const ids = BUNDLED_SAMPLES.map((s) => s.id);
    expect(ids).toEqual([
      'bundled-pin-1593',
      'bundled-pin-148290',
      'bundled-pin-148290-noisy',
      'bundled-pattern-1397',
      'bundled-pattern-1397-noisy',
    ]);
  });

  it.each(BUNDLED_SAMPLES.map((s) => [s.id, s] as const))(
    '%s reproduces its documented expected result',
    (_id, sample) => {
      const report = analyze(sample.samples, sample.config, sample.mode);
      const top =
        sample.mode === 'PATTERN_3X3'
          ? report.patternCandidates[0]?.patternString
          : report.sequenceCandidates[0]?.sequence;
      expect(top).toBe(sample.expected);
    }
  );
});

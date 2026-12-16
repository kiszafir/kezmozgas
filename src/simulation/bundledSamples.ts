/**
 * Bundled, one-tap-loadable recordings backed by the committed MediaPipe
 * keypoint exports in `assets/sample-keypoints/`. Metro bundles the JSON at
 * build time, so these load instantly without the file picker.
 *
 * Each bundled sample carries the recommended input mode and viewpoint config,
 * so selecting it reproduces the documented result (see README).
 */

import pinJson from '../../assets/sample-keypoints/mediapipe-hand-pin-1593.json';
import pin6Json from '../../assets/sample-keypoints/mediapipe-hand-pin-148290.json';
import pin6NoisyJson from '../../assets/sample-keypoints/mediapipe-hand-pin-148290-noisy.json';
import patternJson from '../../assets/sample-keypoints/mediapipe-hand-pattern-1397.json';
import patternNoisyJson from '../../assets/sample-keypoints/mediapipe-hand-pattern-1397-noisy.json';
import {
  MediaPipeFrame,
  mediaPipeFramesToSamples,
} from '../adapters/handTrackerAdapter';
import { HandFrameSample, InputMode, ViewpointConfig } from '../types/analysis';

export interface BundledSample {
  id: string;
  label: string;
  description: string;
  mode: InputMode;
  config: ViewpointConfig;
  /** Expected top candidate (PIN string or pattern path), for display. */
  expected: string;
  samples: HandFrameSample[];
}

const CLEAN_CONFIG: ViewpointConfig = {
  mirrorHorizontal: false,
  tiltAngleDeg: 0,
  occlusionWeight: 0.2,
  minTouchConfidence: 0.3,
  topK: 10,
};

const NOISY_CONFIG: ViewpointConfig = {
  mirrorHorizontal: false,
  tiltAngleDeg: 0,
  occlusionWeight: 0.6,
  minTouchConfidence: 0.25,
  topK: 10,
};

function toSamples(json: unknown): HandFrameSample[] {
  return mediaPipeFramesToSamples(json as unknown as MediaPipeFrame[]);
}

export const BUNDLED_SAMPLES: BundledSample[] = [
  {
    id: 'bundled-pin-1593',
    label: 'PIN 1593 (MediaPipe)',
    description: 'Clean 4-digit PIN keypoint export.',
    mode: 'PIN_4',
    config: CLEAN_CONFIG,
    expected: '1593',
    samples: toSamples(pinJson),
  },
  {
    id: 'bundled-pin-148290',
    label: 'PIN 148290 (MediaPipe)',
    description: 'Clean 6-digit PIN keypoint export.',
    mode: 'PIN_6',
    config: CLEAN_CONFIG,
    expected: '148290',
    samples: toSamples(pin6Json),
  },
  {
    id: 'bundled-pin-148290-noisy',
    label: 'PIN 148290 · noisy (MediaPipe)',
    description: 'Noisy / partially occluded 6-digit PIN (use occlusion 0.6).',
    mode: 'PIN_6',
    config: NOISY_CONFIG,
    expected: '148290',
    samples: toSamples(pin6NoisyJson),
  },
  {
    id: 'bundled-pattern-1397',
    label: 'Pattern 1-3-9-7 (MediaPipe)',
    description: 'Clean 3x3 pattern keypoint export.',
    mode: 'PATTERN_3X3',
    config: CLEAN_CONFIG,
    expected: '1-2-3-6-9-8-7',
    samples: toSamples(patternJson),
  },
  {
    id: 'bundled-pattern-1397-noisy',
    label: 'Pattern 1-3-9-7 · noisy (MediaPipe)',
    description: 'Noisy / partially occluded 3x3 pattern (use occlusion 0.6).',
    mode: 'PATTERN_3X3',
    config: NOISY_CONFIG,
    expected: '1-2-3-6-9-8-7',
    samples: toSamples(patternNoisyJson),
  },
];

/** Look up a bundled sample by id. */
export function getBundledSample(id: string): BundledSample | undefined {
  return BUNDLED_SAMPLES.find((s) => s.id === id);
}

/**
 * Extensible adapter layer for feeding the pipeline with hand-tracking data
 * from free / open-source sources.
 *
 * The pipeline only consumes {@link HandFrameSample}[]; it does not care whether
 * those came from the built-in synthetic generator, from a pre-processed
 * keypoint export (e.g. MediaPipe Hand Landmarker JSON) or from a live native
 * frame processor. Implement {@link HandTrackerAdapter} to plug in a new source.
 */

import { HandFrameSample, Point2D } from '../types/analysis';

/** A source that can yield a sequence of hand-frame samples. */
export interface HandTrackerAdapter<TInput = unknown> {
  readonly name: string;
  /** Whether this adapter can run in the current environment. */
  isAvailable(): boolean;
  /** Produce frame samples from a source-specific input. */
  extract(input: TInput): Promise<HandFrameSample[]>;
}

/**
 * MediaPipe Hand Landmarker produces 21 landmarks per hand with normalized
 * x/y and a relative z. This is the subset of indices the analyzer uses.
 * (WRIST = 0, THUMB_TIP = 4, INDEX_TIP = 8, MIDDLE_TIP = 12, plus the MCP
 * joints 5/9/13/17 whose centroid approximates the palm center.)
 */
export const MEDIAPIPE_LANDMARK = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  PINKY_MCP: 17,
} as const;

/** One normalized landmark as emitted by MediaPipe Tasks Vision. */
export interface MediaPipeLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

/** One frame of a pre-processed MediaPipe keypoint export. */
export interface MediaPipeFrame {
  frameIndex?: number;
  timestampMs: number;
  /** 21 landmarks for the first detected hand (normalized coordinates). */
  landmarks: MediaPipeLandmark[];
}

function centroid(points: Point2D[]): Point2D {
  const n = points.length || 1;
  return {
    x: points.reduce((a, p) => a + p.x, 0) / n,
    y: points.reduce((a, p) => a + p.y, 0) / n,
  };
}

/** Map one MediaPipe frame to a {@link HandFrameSample}. */
function mapMediaPipeFrame(frame: MediaPipeFrame, i: number): HandFrameSample {
  const lm = frame.landmarks;
  if (!lm || lm.length < 21) {
    throw new Error(`Frame ${i} has ${lm ? lm.length : 0} landmarks; expected 21.`);
  }
  const pt = (idx: number): Point2D => ({ x: lm[idx].x, y: lm[idx].y });

  const indexTip = pt(MEDIAPIPE_LANDMARK.INDEX_TIP);
  const palmCenter = centroid([
    pt(MEDIAPIPE_LANDMARK.WRIST),
    pt(MEDIAPIPE_LANDMARK.INDEX_MCP),
    pt(MEDIAPIPE_LANDMARK.MIDDLE_MCP),
    pt(MEDIAPIPE_LANDMARK.RING_MCP),
    pt(MEDIAPIPE_LANDMARK.PINKY_MCP),
  ]);

  // Map MediaPipe z (closer = more negative) into a 0..1 depth proxy.
  const z = lm[MEDIAPIPE_LANDMARK.INDEX_TIP].z;
  const zDepthProxy = Math.max(0, Math.min(1, 0.5 - z * 2));

  const visibilities = lm
    .map((l) => (typeof l.visibility === 'number' ? l.visibility : 1))
    .filter((v) => v >= 0);
  const meanVis = visibilities.reduce((a, v) => a + v, 0) / (visibilities.length || 1);
  const occlusionScore = Math.max(0, Math.min(1, 1 - meanVis));

  return {
    frameIndex: typeof frame.frameIndex === 'number' ? frame.frameIndex : i,
    timestampMs: frame.timestampMs,
    wrist: pt(MEDIAPIPE_LANDMARK.WRIST),
    indexTip,
    middleTip: pt(MEDIAPIPE_LANDMARK.MIDDLE_TIP),
    thumbTip: pt(MEDIAPIPE_LANDMARK.THUMB_TIP),
    palmCenter,
    zDepthProxy,
    occlusionScore,
  };
}

/**
 * Synchronously convert a MediaPipe Hand Landmarker keypoint export into
 * {@link HandFrameSample}[]. Shared by the async adapter and by the bundled
 * sample loader (which needs a synchronous path).
 */
export function mediaPipeFramesToSamples(frames: MediaPipeFrame[]): HandFrameSample[] {
  if (!Array.isArray(frames)) {
    throw new Error('MediaPipe adapter expects an array of frames.');
  }
  return frames.map((f, i) => mapMediaPipeFrame(f, i));
}

/**
 * Adapter for pre-processed MediaPipe Hand Landmarker keypoint exports.
 *
 * Depth proxy: MediaPipe's z is negative when a landmark is closer to the
 * camera, so we map a more-negative index-tip z to a higher `zDepthProxy`
 * (closer to the screen / pressing). Occlusion is derived from the mean
 * inverse visibility when present.
 */
export class MediaPipeKeypointAdapter
  implements HandTrackerAdapter<MediaPipeFrame[]>
{
  readonly name = 'mediapipe-hand-landmarker-json';

  isAvailable(): boolean {
    return true; // pure data transform, always available
  }

  async extract(frames: MediaPipeFrame[]): Promise<HandFrameSample[]> {
    return mediaPipeFramesToSamples(frames);
  }
}

/**
 * Generic adapter for data that is already in {@link HandFrameSample} shape
 * (e.g. produced by a custom exporter or another tracker normalized upstream).
 */
export class RawSampleAdapter implements HandTrackerAdapter<HandFrameSample[]> {
  readonly name = 'raw-hand-frame-samples';
  isAvailable(): boolean {
    return true;
  }
  async extract(samples: HandFrameSample[]): Promise<HandFrameSample[]> {
    return samples;
  }
}

/** Registry of the adapters bundled with the prototype. */
export const BUILT_IN_ADAPTERS: HandTrackerAdapter[] = [
  new RawSampleAdapter(),
  new MediaPipeKeypointAdapter(),
];

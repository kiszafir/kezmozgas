/**
 * MediaPipe Hand Landmarker wrapper (web / WASM).
 *
 * Loads the WASM runtime bundled with the app and the hand-landmark model from
 * Google's public model host, then runs per-frame detection on a <video>.
 */

import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let landmarkerPromise: Promise<HandLandmarker> | null = null;

async function create(delegate: 'GPU' | 'CPU'): Promise<HandLandmarker> {
  const wasmBase = `${import.meta.env.BASE_URL}mediapipe/wasm`;
  const fileset = await FilesetResolver.forVisionTasks(wasmBase);
  return HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numHands: 1,
  });
}

/** Lazily create (and cache) the hand landmarker, falling back to CPU. */
export function getLandmarker(): Promise<HandLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = create('GPU').catch(() => create('CPU'));
  }
  return landmarkerPromise;
}

/** Run detection for one video frame at the given timestamp (ms). */
export function detect(
  landmarker: HandLandmarker,
  video: HTMLVideoElement,
  timestampMs: number
): HandLandmarkerResult {
  return landmarker.detectForVideo(video, timestampMs);
}

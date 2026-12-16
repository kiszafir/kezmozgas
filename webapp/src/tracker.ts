/**
 * MediaPipe Tasks Vision wrappers (web / WASM):
 *  - HandLandmarker: 21 hand landmarks per frame.
 *  - ObjectDetector (EfficientDet-Lite): locates a phone in the scene so finger
 *    positions can be normalized relative to the device.
 *
 * The WASM runtime is served locally (bundled); the models load from Google's
 * public model host.
 */

import {
  FilesetResolver,
  HandLandmarker,
  ObjectDetector,
  type HandLandmarkerResult,
  type ObjectDetectorResult,
} from '@mediapipe/tasks-vision';
import type { PhoneBox } from './frames';

const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const OBJECT_MODEL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;
let handPromise: Promise<HandLandmarker> | null = null;
let objectPromise: Promise<ObjectDetector> | null = null;

function fileset() {
  if (!filesetPromise) {
    filesetPromise = FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}mediapipe/wasm`);
  }
  return filesetPromise;
}

async function createHand(delegate: 'GPU' | 'CPU'): Promise<HandLandmarker> {
  return HandLandmarker.createFromOptions(await fileset(), {
    baseOptions: { modelAssetPath: HAND_MODEL, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  });
}

/** Lazily create (and cache) the hand landmarker, falling back to CPU. */
export function getHandLandmarker(): Promise<HandLandmarker> {
  if (!handPromise) handPromise = createHand('GPU').catch(() => createHand('CPU'));
  return handPromise;
}

async function createObject(delegate: 'GPU' | 'CPU'): Promise<ObjectDetector> {
  return ObjectDetector.createFromOptions(await fileset(), {
    baseOptions: { modelAssetPath: OBJECT_MODEL, delegate },
    runningMode: 'VIDEO',
    scoreThreshold: 0.25,
    maxResults: 5,
  });
}

/** Lazily create (and cache) the object detector, falling back to CPU. */
export function getObjectDetector(): Promise<ObjectDetector> {
  if (!objectPromise) objectPromise = createObject('GPU').catch(() => createObject('CPU'));
  return objectPromise;
}

export function detectHands(
  hand: HandLandmarker,
  video: HTMLVideoElement,
  timestampMs: number
): HandLandmarkerResult {
  return hand.detectForVideo(video, timestampMs);
}

/** Detect the most prominent phone-like object; returns a normalized box or null. */
export function detectPhone(
  detector: ObjectDetector,
  video: HTMLVideoElement,
  timestampMs: number
): PhoneBox | null {
  const res: ObjectDetectorResult = detector.detectForVideo(video, timestampMs);
  const w = video.videoWidth || 1;
  const h = video.videoHeight || 1;
  let best: PhoneBox | null = null;
  let bestScore = -Infinity;
  for (const det of res.detections) {
    const cat = det.categories[0];
    const name = (cat?.categoryName ?? '').toLowerCase();
    const isPhone = name.includes('phone') || name.includes('remote');
    // Prefer an actual phone; otherwise fall back to the largest confident box.
    const score = (cat?.score ?? 0) + (isPhone ? 1 : 0);
    if (score > bestScore && (cat?.score ?? 0) >= 0.25) {
      bestScore = score;
      const b = det.boundingBox!;
      best = { x: b.originX / w, y: b.originY / h, w: b.width / w, h: b.height / h };
    }
  }
  return best;
}

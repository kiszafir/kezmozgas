/**
 * App entry: open the camera, track the hand (MediaPipe Hand Landmarker) and
 * locate the phone (Object Detector), then auto-detect PIN(4/6)/pattern and
 * show the best guesses + a drawing.
 */

import './styles.css';
import {
  getHandLandmarker,
  getObjectDetector,
  detectHands,
  detectPhone,
} from './tracker';
import {
  framesToSamples,
  pickActiveFinger,
  dominantFinger,
  fingerLabel,
  type RawFrame,
  type PhoneBox,
  type Landmark,
} from './frames';
import { detectGesture } from './autodetect';
import { renderResults, type ResultInfo } from './render';
import { analyze } from '../../src/pipeline/analyzerEngine';
import { HandFrameSample, InputMode, ViewpointConfig } from '../../src/types/analysis';
import type { HandLandmarker, ObjectDetector } from '@mediapipe/tasks-vision';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const video = $<HTMLVideoElement>('video');
const overlay = $<HTMLCanvasElement>('overlay');
const recBtn = $<HTMLButtonElement>('recBtn');
const statusEl = $<HTMLParagraphElement>('status');
const results = $<HTMLElement>('results');
const hint = $<HTMLElement>('hint');
const ctx = overlay.getContext('2d');

const CONFIG: ViewpointConfig = {
  mirrorHorizontal: false,
  tiltAngleDeg: 0,
  occlusionWeight: 0.3,
  minTouchConfidence: 0.25,
  topK: 12,
};

let recording = false;
let frames: RawFrame[] = [];
let startTs = 0;
let frameNo = 0;
let rafId = 0;
let stream: MediaStream | null = null;
let handLM: HandLandmarker | null = null;
let objDet: ObjectDetector | null = null;
let lastPhone: PhoneBox | null = null;

function setStatus(msg: string, isError = false): void {
  statusEl.textContent = msg;
  statusEl.classList.toggle('error', isError);
}

async function openCamera(): Promise<void> {
  const get = (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c);
  try {
    stream = await get({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
  } catch {
    stream = await get({ video: true, audio: false });
  }
  video.srcObject = stream;
  await video.play();
  hint.style.display = 'none';
}

function stopCamera(): void {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

/** Choose the hand whose fingertips are closest to the screen (most forward). */
function pickHand(hands: Landmark[][]): Landmark[] | null {
  let best: Landmark[] | null = null;
  let bestZ = -Infinity;
  for (const h of hands) {
    if (!h || h.length < 21) continue;
    const z = Math.max(...h.map((l) => 0.5 - l.z * 2));
    if (z > bestZ) {
      bestZ = z;
      best = h;
    }
  }
  return best;
}

function drawOverlay(hand: Landmark[] | null, phone: PhoneBox | null): void {
  if (!ctx) return;
  const W = (overlay.width = video.videoWidth || 640);
  const H = (overlay.height = video.videoHeight || 480);
  ctx.clearRect(0, 0, W, H);

  if (phone) {
    ctx.strokeStyle = '#2bd4a0';
    ctx.lineWidth = 3;
    ctx.strokeRect(phone.x * W, phone.y * H, phone.w * W, phone.h * H);
  }
  if (hand) {
    ctx.fillStyle = '#3f9bff';
    for (const l of hand) {
      ctx.beginPath();
      ctx.arc(l.x * W, l.y * H, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const active = pickActiveFinger(hand);
    const tipIdx = { thumb: 4, index: 8, middle: 12, ring: 16, pinky: 20 }[active];
    const tip = hand[tipIdx];
    ctx.fillStyle = '#ffd04b';
    ctx.beginPath();
    ctx.arc(tip.x * W, tip.y * H, 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function loop(): void {
  if (!recording || !handLM) return;
  const now = performance.now();
  if (video.readyState >= 2) {
    const hres = detectHands(handLM, video, now);
    const hand = pickHand(hres.landmarks ?? []);

    // Run the (heavier) object detector every few frames; the phone is static.
    if (objDet && frameNo % 5 === 0) {
      try {
        lastPhone = detectPhone(objDet, video, now) ?? lastPhone;
      } catch {
        /* ignore a transient object-detector frame error */
      }
    }

    if (hand) {
      frames.push({
        timestampMs: now - startTs,
        landmarks: hand.map((l) => ({
          x: l.x,
          y: l.y,
          z: l.z,
          visibility: (l as { visibility?: number }).visibility,
        })),
        phone: lastPhone,
      });
    }
    drawOverlay(hand, lastPhone);
  }
  frameNo++;
  rafId = requestAnimationFrame(loop);
}

function evaluate(samples: HandFrameSample[], info: ResultInfo): void {
  const g = detectGesture(samples);
  const hasCands = (r: ReturnType<typeof analyze>): boolean =>
    r.mode === 'PATTERN_3X3' ? r.patternCandidates.length > 0 : r.sequenceCandidates.length > 0;

  let report = analyze(samples, CONFIG, g.mode);
  if (!hasCands(report)) {
    const order: InputMode[] = ['PIN_4', 'PIN_6', 'PATTERN_3X3'];
    for (const m of order) {
      if (m === g.mode) continue;
      const r = analyze(samples, CONFIG, m);
      if (hasCands(r)) {
        report = r;
        break;
      }
    }
  }
  renderResults(results, report, info);
}

async function startRecording(): Promise<void> {
  recBtn.disabled = true;
  results.hidden = true;
  setStatus('Modellek és kamera betöltése…');
  try {
    [handLM, objDet] = await Promise.all([getHandLandmarker(), getObjectDetector()]);
    await openCamera();
  } catch {
    setStatus('Nem sikerült megnyitni a kamerát. Engedélyezd a kamerát, és próbáld újra.', true);
    recBtn.disabled = false;
    return;
  }
  frames = [];
  lastPhone = null;
  frameNo = 0;
  startTs = performance.now();
  recording = true;
  recBtn.disabled = false;
  recBtn.textContent = '■ Leállítás és kiértékelés';
  recBtn.classList.add('recording');
  setStatus('Felvétel… „gépeld be" a PIN-t vagy mintát az ujjaddal a telefon fölött.');
  rafId = requestAnimationFrame(loop);
}

function stopRecording(): void {
  recording = false;
  cancelAnimationFrame(rafId);
  stopCamera();
  if (ctx) ctx.clearRect(0, 0, overlay.width, overlay.height);
  recBtn.textContent = '● Videózás indítása';
  recBtn.classList.remove('recording');

  if (frames.length < 12) {
    setStatus('Túl rövid volt, vagy nem látszott a kéz. Próbáld újra, jól megvilágítva.', true);
    return;
  }
  setStatus('Kiértékelés…');
  try {
    const { samples, activeCounts, phoneRatio } = framesToSamples(frames);
    evaluate(samples, {
      dominantFinger: fingerLabel(dominantFinger(activeCounts)),
      phoneDetected: phoneRatio >= 0.3,
    });
    setStatus(`Kész — ${frames.length} képkocka feldolgozva.`);
  } catch (err) {
    setStatus('Hiba a kiértékelés közben: ' + (err instanceof Error ? err.message : String(err)), true);
  }
}

recBtn.addEventListener('click', () => {
  if (recording) stopRecording();
  else void startRecording();
});

// Dev-only self-test (stripped from production): window.__demo('case1-pin4')
if (import.meta.env.DEV) {
  (window as unknown as { __demo: (id?: string) => Promise<void> }).__demo = async (
    id = 'case1-pin4'
  ) => {
    const { getSyntheticCase } = await import('../../src/simulation/syntheticCases');
    const c = getSyntheticCase(id);
    if (c) evaluate(c.samples, { dominantFinger: 'mutató', phoneDetected: false });
  };
}

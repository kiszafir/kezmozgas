/**
 * App entry: open the camera, record a short clip while tracking the hand with
 * MediaPipe, then auto-detect PIN(4/6)/pattern and show the best guesses + a drawing.
 */

import './styles.css';
import { getLandmarker, detect } from './tracker';
import { detectGesture } from './autodetect';
import { renderResults } from './render';
import { analyze } from '../../src/pipeline/analyzerEngine';
import { mediaPipeFramesToSamples, type MediaPipeFrame } from '../../src/adapters/handTrackerAdapter';
import { HandFrameSample, InputMode, ViewpointConfig } from '../../src/types/analysis';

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
let frames: MediaPipeFrame[] = [];
let startTs = 0;
let rafId = 0;
let stream: MediaStream | null = null;

function setStatus(msg: string, isError = false): void {
  statusEl.textContent = msg;
  statusEl.classList.toggle('error', isError);
}

async function openCamera(): Promise<void> {
  const tryGet = (c: MediaStreamConstraints): Promise<MediaStream> =>
    navigator.mediaDevices.getUserMedia(c);
  try {
    stream = await tryGet({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
  } catch {
    stream = await tryGet({ video: true, audio: false });
  }
  video.srcObject = stream;
  await video.play();
  hint.style.display = 'none';
}

function stopCamera(): void {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
}

function drawOverlay(landmarks: Array<{ x: number; y: number }>): void {
  if (!ctx) return;
  if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
    overlay.width = video.videoWidth || 640;
    overlay.height = video.videoHeight || 480;
  }
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  ctx.fillStyle = '#3f9bff';
  for (const l of landmarks) {
    ctx.beginPath();
    ctx.arc(l.x * overlay.width, l.y * overlay.height, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tip = landmarks[8];
  if (tip) {
    ctx.fillStyle = '#2bd4a0';
    ctx.beginPath();
    ctx.arc(tip.x * overlay.width, tip.y * overlay.height, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function loop(): void {
  if (!recording) return;
  const now = performance.now();
  if (video.readyState >= 2) {
    getLandmarker().then((lm) => {
      if (!recording) return;
      const res = detect(lm, video, now);
      const hand = res.landmarks && res.landmarks[0];
      if (hand && hand.length >= 21) {
        frames.push({
          timestampMs: now - startTs,
          landmarks: hand.map((l) => ({
            x: l.x,
            y: l.y,
            z: l.z,
            visibility: (l as { visibility?: number }).visibility,
          })),
        });
        drawOverlay(hand);
      }
    });
  }
  rafId = requestAnimationFrame(loop);
}

function evaluate(samples: HandFrameSample[]): void {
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
  renderResults(results, report, g);
}

async function startRecording(): Promise<void> {
  recBtn.disabled = true;
  results.hidden = true;
  setStatus('Modell és kamera betöltése…');
  try {
    await getLandmarker();
    await openCamera();
  } catch (err) {
    setStatus(
      'Nem sikerült megnyitni a kamerát. Engedélyezd a kamera-hozzáférést, és próbáld újra.',
      true
    );
    recBtn.disabled = false;
    return;
  }
  frames = [];
  startTs = performance.now();
  recording = true;
  recBtn.disabled = false;
  recBtn.textContent = '■ Leállítás és kiértékelés';
  recBtn.classList.add('recording');
  setStatus('Felvétel… „gépeld be" a PIN-t vagy mintát az ujjaddal a kamera előtt.');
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
    const samples = mediaPipeFramesToSamples(frames);
    evaluate(samples);
    setStatus(`Kész — ${frames.length} képkocka feldolgozva.`);
  } catch (err) {
    setStatus('Hiba a kiértékelés közben: ' + (err instanceof Error ? err.message : String(err)), true);
  }
}

recBtn.addEventListener('click', () => {
  if (recording) stopRecording();
  else void startRecording();
});

// Dev-only self-test (stripped from the production build): window.__demo('case1-pin4')
if (import.meta.env.DEV) {
  (window as unknown as { __demo: (id?: string) => Promise<void> }).__demo = async (
    id = 'case1-pin4'
  ) => {
    const { getSyntheticCase } = await import('../../src/simulation/syntheticCases');
    const c = getSyntheticCase(id);
    if (c) evaluate(c.samples);
  };
}

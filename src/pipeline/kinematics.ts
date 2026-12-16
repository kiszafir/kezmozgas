/**
 * Kinematics stage.
 *
 * Smooths the raw per-frame hand samples and derives velocity, speed,
 * acceleration, heading and turn-angle for the tracked pointer (the index
 * fingertip, which is the finger that performs touches in these recordings).
 */

import { HandFrameSample, KinematicsSample, Point2D } from '../types/analysis';

/** Centered moving-average smoothing of a point series. */
export function smoothPoints(points: Point2D[], window = 3): Point2D[] {
  if (points.length === 0) return [];
  const half = Math.floor(window / 2);
  const out: Point2D[] = [];
  for (let i = 0; i < points.length; i++) {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let j = i - half; j <= i + half; j++) {
      if (j < 0 || j >= points.length) continue;
      sx += points[j].x;
      sy += points[j].y;
      n++;
    }
    out.push({ x: sx / n, y: sy / n });
  }
  return out;
}

/** Centered moving-average smoothing of a scalar series. */
export function smoothScalar(values: number[], window = 3): number[] {
  if (values.length === 0) return [];
  const half = Math.floor(window / 2);
  const out: number[] = [];
  for (let i = 0; i < values.length; i++) {
    let s = 0;
    let n = 0;
    for (let j = i - half; j <= i + half; j++) {
      if (j < 0 || j >= values.length) continue;
      s += values[j];
      n++;
    }
    out.push(s / n);
  }
  return out;
}

function headingDegrees(vx: number, vy: number): number {
  if (vx === 0 && vy === 0) return 0;
  let deg = (Math.atan2(vy, vx) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

/** Smallest absolute angular difference between two headings, folded to 0..180. */
function headingDelta(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

/**
 * Compute the kinematics series for a recording.
 *
 * Kinematics are computed directly in the observed (camera) frame from the
 * index fingertip. The viewpoint transform is applied only once, downstream in
 * {@link mapZones}, which maps a touch position onto the keypad/pattern grid —
 * applying it here as well would transform twice and misplace mirrored/tilted
 * recordings.
 */
export function computeKinematics(
  samples: HandFrameSample[],
  smoothingWindow = 3
): KinematicsSample[] {
  const n = samples.length;
  if (n === 0) return [];

  const rawPos: Point2D[] = samples.map((s) => ({ x: s.indexTip.x, y: s.indexTip.y }));
  const pos = smoothPoints(rawPos, smoothingWindow);
  const z = smoothScalar(
    samples.map((s) => s.zDepthProxy),
    smoothingWindow
  );

  const out: KinematicsSample[] = [];
  let prevSpeed = 0;
  let prevHeading = 0;

  for (let i = 0; i < n; i++) {
    const t = samples[i].timestampMs;
    let vx = 0;
    let vy = 0;
    let speed = 0;
    let accel = 0;
    let heading = prevHeading;
    let turn = 0;

    if (i > 0) {
      const dtMs = Math.max(1e-6, samples[i].timestampMs - samples[i - 1].timestampMs);
      const dtSec = dtMs / 1000;
      vx = (pos[i].x - pos[i - 1].x) / dtSec;
      vy = (pos[i].y - pos[i - 1].y) / dtSec;
      speed = Math.sqrt(vx * vx + vy * vy);
      accel = (speed - prevSpeed) / dtSec;
      if (speed > 1e-6) {
        heading = headingDegrees(vx, vy);
        turn = headingDelta(heading, prevHeading);
      } else {
        heading = prevHeading;
        turn = 0;
      }
    }

    out.push({
      timestampMs: t,
      pos: pos[i],
      vx,
      vy,
      speed,
      accel,
      headingDeg: heading,
      turnAngleDeg: turn,
      zDepthProxy: z[i],
    });

    prevSpeed = speed;
    prevHeading = heading;
  }

  return out;
}

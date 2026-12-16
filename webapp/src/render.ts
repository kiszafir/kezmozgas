/**
 * Builds the results UI: detected type, best guess, candidate list and an SVG
 * drawing of the keypad / pattern grid with the recovered path.
 */

import { AnalysisReport } from '../../src/types/analysis';
import { modeLabel } from './autodetect';
import {
  NUMERIC_LAYOUT,
  getNumericKeyCenter,
  getPatternNodeCenter,
} from '../../src/constants/keypadGrid';

const pct = (p: number): number => Math.round(p * 100);

interface Cand {
  val: string;
  p: number;
}

export interface ResultInfo {
  /** Hungarian label of the finger used most (e.g. "mutató"). */
  dominantFinger: string;
  /** Whether a phone was detected in enough frames. */
  phoneDetected: boolean;
}

export function renderResults(
  container: HTMLElement,
  report: AnalysisReport,
  info: ResultInfo
): void {
  const isPattern = report.mode === 'PATTERN_3X3';
  const cands: Cand[] = isPattern
    ? report.patternCandidates.map((c) => ({ val: c.patternString, p: c.probability }))
    : report.sequenceCandidates.map((c) => ({ val: c.sequence, p: c.probability }));
  const top = cands[0] ?? null;

  const guessHtml = top
    ? `<div class="guessLabel">Legvalószínűbb tipp</div><div class="guess">${top.val}</div>`
    : `<div class="guessLabel">Nem sikerült tippet adni ebből a felvételből.</div>`;

  const listHtml = cands
    .slice(0, 8)
    .map(
      (c, i) => `
      <li class="candRow">
        <span class="candRank">${i + 1}.</span>
        <span class="candVal">${c.val}</span>
        <span class="candBar"><span style="width:${pct(c.p)}%"></span></span>
        <span class="candPct">${pct(c.p)}%</span>
      </li>`
    )
    .join('');

  const svg = buildSvg(report, top ? top.val : null);

  container.innerHTML = `
    <div class="card">
      <div class="detected">
        <span class="type">${modeLabel(report.mode)}</span>
        <span class="meta">${report.touches.length} érintés · ${(report.durationMs / 1000).toFixed(1)} mp</span>
      </div>
      <div class="meta2">Aktív ujj: ${info.dominantFinger} · Telefon: ${info.phoneDetected ? 'észlelve' : 'nem észlelve'}</div>
      ${guessHtml}
    </div>
    <div class="card"><div class="drawWrap">${svg}</div></div>
    ${cands.length ? `<div class="card"><ul class="candList">${listHtml}</ul></div>` : ''}
  `;
  container.hidden = false;
}

function buildSvg(report: AnalysisReport, topVal: string | null): string {
  const isPattern = report.mode === 'PATTERN_3X3';
  const W = isPattern ? 260 : 240;
  const H = isPattern ? 260 : 320;
  const map = (p: { x: number; y: number }): { x: number; y: number } => ({
    x: p.x * W,
    y: p.y * H,
  });

  const parts: string[] = [];

  // Base grid.
  if (isPattern) {
    for (let node = 1; node <= 9; node++) {
      const c = map(getPatternNodeCenter(node));
      parts.push(
        `<circle cx="${c.x}" cy="${c.y}" r="16" fill="#1a222d" stroke="#2b3a4d"/>`,
        `<text x="${c.x}" y="${c.y + 4}" text-anchor="middle" font-size="11" fill="#5f7488">${node}</text>`
      );
    }
  } else {
    for (let r = 0; r < NUMERIC_LAYOUT.length; r++) {
      for (let col = 0; col < NUMERIC_LAYOUT[r].length; col++) {
        const key = NUMERIC_LAYOUT[r][col];
        const c = map(getNumericKeyCenter(key));
        parts.push(
          `<rect x="${c.x - 26}" y="${c.y - 26}" width="52" height="52" rx="12" fill="#1a222d" stroke="#2b3a4d"/>`,
          `<text x="${c.x}" y="${c.y + 5}" text-anchor="middle" font-size="15" fill="#5f7488">${key}</text>`
        );
      }
    }
  }

  // Faint fingertip trajectory.
  if (report.kinematics.length > 1) {
    const pts = report.kinematics
      .map((k) => {
        const m = map(k.pos);
        return `${m.x.toFixed(1)},${m.y.toFixed(1)}`;
      })
      .join(' ');
    parts.push(
      `<polyline points="${pts}" fill="none" stroke="#3f9bff" stroke-opacity="0.35" stroke-width="2"/>`
    );
  }

  // Detected tap positions.
  for (const t of report.touches) {
    const m = map(t.position);
    parts.push(`<circle cx="${m.x}" cy="${m.y}" r="4" fill="#ff5d5d"/>`);
  }

  // Best-guess overlay.
  if (topVal) {
    if (isPattern) {
      const nodes = topVal.split('-').map(Number).filter((n) => n >= 1 && n <= 9);
      const linePts = nodes
        .map((n) => {
          const m = map(getPatternNodeCenter(n));
          return `${m.x},${m.y}`;
        })
        .join(' ');
      parts.push(
        `<polyline points="${linePts}" fill="none" stroke="#2bd4a0" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`
      );
      nodes.forEach((n) => {
        const m = map(getPatternNodeCenter(n));
        parts.push(`<circle cx="${m.x}" cy="${m.y}" r="7" fill="#2bd4a0"/>`);
      });
    } else {
      topVal.split('').forEach((d, i) => {
        const c = map(getNumericKeyCenter(d));
        parts.push(
          `<circle cx="${c.x}" cy="${c.y}" r="20" fill="none" stroke="#2bd4a0" stroke-width="2.5"/>`,
          `<circle cx="${c.x + 18}" cy="${c.y - 18}" r="9" fill="#2bd4a0"/>`,
          `<text x="${c.x + 18}" y="${c.y - 14}" text-anchor="middle" font-size="10" font-weight="700" fill="#06121f">${i + 1}</text>`
        );
      });
    }
  }

  return `<svg class="draw" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

/**
 * Pattern analysis stage (3x3 Android-style pattern lock).
 *
 * The detected touch candidates are treated as the pattern's vertices (corners
 * / endpoints). Each vertex is mapped to candidate nodes via its zone
 * distribution; a bounded beam search enumerates node sequences, and the
 * straight segments between consecutive vertices have their crossed nodes
 * inserted as inferred intermediates (following the standard rule that an
 * intermediate is skipped only if it was already visited).
 *
 * Valid patterns require at least 4 distinct nodes and never repeat a node.
 */

import {
  PatternCandidate,
  TouchCandidateEvent,
  ViewpointConfig,
} from '../types/analysis';
import { getIntermediateNode, PATTERN_NODES } from '../constants/keypadGrid';

const EPS = 1e-9;
const MIN_PATTERN_NODES = 4;

interface NodeOption {
  node: number;
  weight: number;
}

interface VertexBeamEntry {
  nodes: number[];
  logp: number;
  logSum: number;
  count: number;
}

/** Normalized node distribution for one vertex, from its zone weights. */
function nodeDistribution(touch: TouchCandidateEvent): NodeOption[] {
  const valid = new Set(PATTERN_NODES.map(String));
  const nodes = touch.zoneWeights.filter((z) => valid.has(z.key));
  const total = nodes.reduce((acc, z) => acc + z.weight, 0);
  if (total <= 0) return [];
  return nodes
    .map((z) => ({ node: Number(z.key), weight: z.weight / total }))
    .sort((a, b) => b.weight - a.weight || a.node - b.node);
}

/**
 * Expand a sequence of explicitly touched vertices into the full node path,
 * inserting inferred intermediate nodes. Returns null if the resulting path
 * repeats any node (an invalid pattern).
 */
export function expandPath(
  vertices: number[]
): { path: number[]; inferred: number[] } | null {
  // Collapse consecutive duplicate vertices.
  const collapsed: number[] = [];
  for (const v of vertices) {
    if (collapsed.length === 0 || collapsed[collapsed.length - 1] !== v) {
      collapsed.push(v);
    }
  }

  const path: number[] = [];
  const inferred: number[] = [];
  const visited = new Set<number>();

  const pushNode = (node: number): boolean => {
    if (visited.has(node)) return false; // repeated node -> invalid pattern
    visited.add(node);
    path.push(node);
    return true;
  };

  for (let i = 0; i < collapsed.length; i++) {
    const node = collapsed[i];
    if (i > 0) {
      const inter = getIntermediateNode(collapsed[i - 1], node);
      // The intermediate is registered only if it has not been used yet.
      if (inter !== null && !visited.has(inter)) {
        if (!pushNode(inter)) return null;
        inferred.push(inter);
      }
    }
    if (!pushNode(node)) return null;
  }

  return { path, inferred };
}

/**
 * Analyze a 3x3 pattern recording and return a normalized Top-K candidate list.
 */
export function analyzePattern(
  touches: TouchCandidateEvent[],
  config: ViewpointConfig
): PatternCandidate[] {
  if (touches.length < 2) return [];

  const ordered = [...touches].sort((a, b) => a.startTimeMs - b.startTimeMs);
  const perVertex = ordered.map(nodeDistribution);
  if (perVertex.some((d) => d.length === 0)) return [];

  const beamWidth = Math.max(config.topK * 2, 20);
  const optionsPerVertex = 3;

  let beam: VertexBeamEntry[] = [{ nodes: [], logp: 0, logSum: 0, count: 0 }];
  for (const dist of perVertex) {
    const options = dist.slice(0, optionsPerVertex);
    const next: VertexBeamEntry[] = [];
    for (const entry of beam) {
      for (const opt of options) {
        const w = Math.max(opt.weight, EPS);
        next.push({
          nodes: [...entry.nodes, opt.node],
          logp: entry.logp + Math.log(w),
          logSum: entry.logSum + Math.log(w),
          count: entry.count + 1,
        });
      }
    }
    next.sort((a, b) => b.logp - a.logp);
    beam = next.slice(0, beamWidth);
  }

  const seen = new Set<string>();
  const scored: Array<{
    nodes: number[];
    inferred: number[];
    rawScore: number;
    explanation: string;
  }> = [];

  for (const entry of beam) {
    const expanded = expandPath(entry.nodes);
    if (!expanded) continue; // invalid (repeated node)
    if (expanded.path.length < MIN_PATTERN_NODES) continue;

    const patternString = expanded.path.join('-');
    if (seen.has(patternString)) continue;
    seen.add(patternString);

    const vertexScore = Math.exp(entry.logSum / Math.max(1, entry.count));
    const intermediatePenalty = Math.pow(0.95, expanded.inferred.length);
    const rawScore = vertexScore * intermediatePenalty;

    const explanation =
      `Path ${patternString}: vertex confidence ${vertexScore.toFixed(2)}` +
      (expanded.inferred.length > 0
        ? `, inferred intermediates [${expanded.inferred.join(', ')}]`
        : '');

    scored.push({
      nodes: expanded.path,
      inferred: expanded.inferred,
      rawScore,
      explanation,
    });
  }

  scored.sort(
    (a, b) => b.rawScore - a.rawScore || a.nodes.join('-').localeCompare(b.nodes.join('-'))
  );
  const topK = scored.slice(0, config.topK);
  const sumRaw = topK.reduce((acc, c) => acc + c.rawScore, 0) || 1;

  return topK.map((c) => ({
    nodes: c.nodes,
    patternString: c.nodes.join('-'),
    probability: c.rawScore / sumRaw,
    rawScore: c.rawScore,
    inferredIntermediates: c.inferred,
    explanation: c.explanation,
  }));
}

/**
 * Zone-mapping stage.
 *
 * Converts a single touch position into a soft distribution of candidate keys
 * (numeric keypad) or nodes (3x3 pattern grid). The primary key plus its
 * neighbours receive distance-weighted probability mass, softened by occlusion
 * and tilt so uncertain recordings yield flatter distributions.
 */

import { InputMode, Point2D, ViewpointConfig, ZoneWeight } from '../types/analysis';
import {
  applyViewpointTransform,
  distance2D,
  getNumericKeyCenters,
  getPatternNodeCenters,
} from '../constants/keypadGrid';

/** Base softmax temperature (smaller = sharper distribution). */
const BASE_TEMPERATURE = 0.12;

interface KeyGeometry {
  key: string;
  center: Point2D;
}

function geometryForMode(mode: InputMode): KeyGeometry[] {
  if (mode === 'PATTERN_3X3') {
    const centers = getPatternNodeCenters();
    return Object.keys(centers).map((k) => ({ key: k, center: centers[Number(k)] }));
  }
  const centers = getNumericKeyCenters();
  return Object.keys(centers).map((k) => ({ key: k, center: centers[k] }));
}

/**
 * Map a touch position to a ranked {@link ZoneWeight} distribution.
 *
 * @param position Observed (camera-frame) touch position, normalized 0..1.
 * @param mode     Input mode selecting the key/node set.
 * @param config   Viewpoint config (mirror, tilt, occlusion softening).
 * @param maxZones Maximum number of zones to keep (primary + neighbours).
 */
export function mapZones(
  position: Point2D,
  mode: InputMode,
  config: ViewpointConfig,
  maxZones = 5
): ZoneWeight[] {
  const geometry = geometryForMode(mode);
  const tiltRad = (config.tiltAngleDeg * Math.PI) / 180;
  // Tilt increases vertical positional uncertainty.
  const tiltFactor = Math.abs(Math.sin(tiltRad)) * 0.5;
  // Occlusion softens (flattens) the distribution.
  const temperature = BASE_TEMPERATURE * (1 + config.occlusionWeight);

  const scored = geometry.map((g) => {
    const observedCenter = applyViewpointTransform(g.center, config);
    const dxy = distance2D(position, observedCenter);
    const dx = position.x - observedCenter.x;
    const dy = (position.y - observedCenter.y) * (1 + tiltFactor);
    const distAniso = Math.sqrt(dx * dx + dy * dy);
    const score = Math.exp(-distAniso / temperature);
    return { key: g.key, score, distance: dxy };
  });

  scored.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const top = scored.slice(0, maxZones);
  const sum = top.reduce((acc, s) => acc + s.score, 0) || 1;

  return top.map((s) => ({
    key: s.key,
    weight: s.score / sum,
    distance: s.distance,
  }));
}

/**
 * Visualizes, on a normalized canvas, the keypad/pattern grid (drawn in the
 * observed camera frame), the fingertip trajectory, the detected touch zones
 * and — for pattern mode — the inferred node path.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line, Circle, Rect, Polyline, G, Text as SvgText } from 'react-native-svg';
import {
  InputMode,
  KinematicsSample,
  TouchCandidateEvent,
  ViewpointConfig,
  Point2D,
} from '../types/analysis';
import {
  applyViewpointTransform,
  getNumericKeyCenters,
  getPatternNodeCenters,
  getPatternNodeCenter,
  NUMERIC_COLS,
  NUMERIC_ROWS,
  PATTERN_COLS,
  PATTERN_ROWS,
} from '../constants/keypadGrid';

interface Props {
  mode: InputMode;
  config: ViewpointConfig;
  kinematics: KinematicsSample[];
  touches: TouchCandidateEvent[];
  /** Optional pattern node path to highlight (1..9). */
  patternNodes?: number[];
  size?: number;
}

export function GridOverlayView({
  mode,
  config,
  kinematics,
  touches,
  patternNodes,
  size = 300,
}: Props): React.ReactElement {
  const px = (p: Point2D): { x: number; y: number } => ({
    x: p.x * size,
    y: p.y * size,
  });

  const isPattern = mode === 'PATTERN_3X3';
  const cols = isPattern ? PATTERN_COLS : NUMERIC_COLS;
  const rows = isPattern ? PATTERN_ROWS : NUMERIC_ROWS;

  const centers: Array<{ key: string; p: Point2D }> = isPattern
    ? Object.entries(getPatternNodeCenters()).map(([k, p]) => ({
        key: k,
        p: applyViewpointTransform(p as Point2D, config),
      }))
    : Object.entries(getNumericKeyCenters()).map(([k, p]) => ({
        key: k,
        p: applyViewpointTransform(p as Point2D, config),
      }));

  const trajectoryPoints = kinematics
    .map((k) => {
      const q = px(k.pos);
      return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
    })
    .join(' ');

  const patternPath = (patternNodes ?? [])
    .map((n) => px(applyViewpointTransform(getPatternNodeCenter(n), config)))
    .map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`)
    .join(' ');

  return (
    <View style={styles.container}>
      <Svg width={size} height={size}>
        <Rect x={0} y={0} width={size} height={size} fill="#0d1117" rx={10} />

        {/* Cell grid lines */}
        <G>
          {Array.from({ length: cols + 1 }).map((_, i) => (
            <Line
              key={`v${i}`}
              x1={(i / cols) * size}
              y1={0}
              x2={(i / cols) * size}
              y2={size}
              stroke="#21262d"
              strokeWidth={1}
            />
          ))}
          {Array.from({ length: rows + 1 }).map((_, i) => (
            <Line
              key={`h${i}`}
              x1={0}
              y1={(i / rows) * size}
              x2={size}
              y2={(i / rows) * size}
              stroke="#21262d"
              strokeWidth={1}
            />
          ))}
        </G>

        {/* Key / node centers with labels */}
        {centers.map(({ key, p }) => {
          const q = px(p);
          return (
            <G key={`c${key}`}>
              <Circle cx={q.x} cy={q.y} r={isPattern ? 10 : 7} fill="#30363d" />
              <SvgText
                x={q.x}
                y={q.y + 4}
                fontSize={11}
                fill="#8b949e"
                textAnchor="middle"
              >
                {key}
              </SvgText>
            </G>
          );
        })}

        {/* Inferred pattern path */}
        {isPattern && patternPath.length > 0 && (
          <Polyline
            points={patternPath}
            fill="none"
            stroke="#58a6ff"
            strokeWidth={3}
            strokeOpacity={0.9}
          />
        )}

        {/* Fingertip trajectory */}
        {trajectoryPoints.length > 0 && (
          <Polyline
            points={trajectoryPoints}
            fill="none"
            stroke="#3fb950"
            strokeWidth={2}
            strokeOpacity={0.7}
          />
        )}

        {/* Detected touches */}
        {touches.map((t, i) => {
          const q = px(t.position);
          return (
            <G key={t.id}>
              <Circle
                cx={q.x}
                cy={q.y}
                r={8 + t.confidence * 6}
                fill="#f85149"
                fillOpacity={0.25}
              />
              <Circle cx={q.x} cy={q.y} r={4} fill="#f85149" />
              <SvgText x={q.x + 8} y={q.y - 8} fontSize={10} fill="#f0f6fc">
                {String(i + 1)}
              </SvgText>
            </G>
          );
        })}
      </Svg>
      <View style={styles.legendRow}>
        <Legend color="#3fb950" label="Trajectory" />
        <Legend color="#f85149" label="Touch" />
        {isPattern && <Legend color="#58a6ff" label="Path" />}
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }): React.ReactElement {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center' },
  legendRow: { flexDirection: 'row', marginTop: 8, gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center' },
  legendDot: { width: 10, height: 10, borderRadius: 5, marginRight: 5 },
  legendText: { color: '#8b949e', fontSize: 12 },
});

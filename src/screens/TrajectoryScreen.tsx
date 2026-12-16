/**
 * Trajectory screen: a larger motion overlay plus per-recording kinematics
 * statistics and a detailed list of the detected touch events.
 */

import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { AnalysisReport, InputMode, ViewpointConfig } from '../types/analysis';
import { GridOverlayView } from '../components/GridOverlayView';

export interface TrajectoryScreenProps {
  report: AnalysisReport;
  mode: InputMode;
  config: ViewpointConfig;
}

export function TrajectoryScreen({
  report,
  mode,
  config,
}: TrajectoryScreenProps): React.ReactElement {
  const speeds = report.kinematics.map((k) => k.speed);
  const peakSpeed = speeds.length ? Math.max(...speeds) : 0;
  const meanSpeed = speeds.length
    ? speeds.reduce((a, b) => a + b, 0) / speeds.length
    : 0;
  const peakTurn = report.kinematics.length
    ? Math.max(...report.kinematics.map((k) => k.turnAngleDeg))
    : 0;
  const topPattern = report.patternCandidates[0];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Trajectory & Kinematics</Text>

      <View style={styles.card}>
        <GridOverlayView
          mode={mode}
          config={config}
          kinematics={report.kinematics}
          touches={report.touches}
          patternNodes={topPattern?.nodes}
          size={320}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Kinematics</Text>
        <Stat label="Peak speed (1/s)" value={peakSpeed.toFixed(2)} />
        <Stat label="Mean speed (1/s)" value={meanSpeed.toFixed(2)} />
        <Stat label="Peak turn angle" value={`${peakTurn.toFixed(0)}°`} />
        <Stat label="Samples" value={String(report.kinematics.length)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Detected touches ({report.touches.length})</Text>
        {report.touches.length === 0 && (
          <Text style={styles.empty}>No touch events detected.</Text>
        )}
        {report.touches.map((t, i) => (
          <View key={t.id} style={styles.touchRow}>
            <View style={styles.touchHeader}>
              <Text style={styles.touchIndex}>#{i + 1}</Text>
              <Text style={styles.touchTime}>{t.peakTimeMs} ms</Text>
              <Text style={styles.touchConf}>
                conf {(t.confidence * 100).toFixed(0)}%
              </Text>
            </View>
            <Text style={styles.touchMeta}>
              pos ({t.position.x.toFixed(2)}, {t.position.y.toFixed(2)}) · top zone{' '}
              {t.zoneWeights[0]
                ? `${t.zoneWeights[0].key} ${(t.zoneWeights[0].weight * 100).toFixed(0)}%`
                : '—'}
            </Text>
            <Text style={styles.touchTriggers}>{t.triggers.join(' · ')}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#010409' },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  h1: { color: '#f0f6fc', fontSize: 22, fontWeight: '700' },
  card: {
    backgroundColor: '#161b22',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#21262d',
  },
  cardTitle: { color: '#f0f6fc', fontSize: 15, fontWeight: '600', marginBottom: 10 },
  empty: { color: '#8b949e', fontStyle: 'italic' },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  statLabel: { color: '#8b949e', fontSize: 13 },
  statValue: { color: '#f0f6fc', fontSize: 13, fontWeight: '600' },
  touchRow: {
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#21262d',
  },
  touchHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  touchIndex: { color: '#f0f6fc', fontSize: 14, fontWeight: '700' },
  touchTime: { color: '#8b949e', fontSize: 12, flex: 1 },
  touchConf: { color: '#3fb950', fontSize: 12, fontWeight: '600' },
  touchMeta: { color: '#c9d1d9', fontSize: 12, marginTop: 4 },
  touchTriggers: { color: '#6e7681', fontSize: 11, marginTop: 2 },
});

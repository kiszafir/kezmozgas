/**
 * Primary screen: choose a data source (synthetic case or a loaded keypoint
 * file), calibrate the viewpoint, and see a live analysis summary with the
 * grid / trajectory / touch overlay.
 */

import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { AnalysisReport, InputMode, ViewpointConfig } from '../types/analysis';
import { SyntheticCase } from '../simulation/syntheticCases';
import { BundledSample } from '../simulation/bundledSamples';
import { CalibrationPanel } from '../components/CalibrationPanel';
import { GridOverlayView } from '../components/GridOverlayView';

export interface AnalyzerScreenProps {
  mode: InputMode;
  config: ViewpointConfig;
  report: AnalysisReport;
  cases: SyntheticCase[];
  bundledSamples: BundledSample[];
  selectedCaseId: string | null;
  selectedBundledId: string | null;
  dataSourceLabel: string;
  onSelectCase: (id: string) => void;
  onSelectBundled: (id: string) => void;
  onModeChange: (mode: InputMode) => void;
  onConfigChange: (config: ViewpointConfig) => void;
  onPickKeypoints: () => void;
}

export function AnalyzerScreen(props: AnalyzerScreenProps): React.ReactElement {
  const { report, mode, config, cases, bundledSamples, selectedCaseId, selectedBundledId } =
    props;
  const topPattern = report.patternCandidates[0];
  const topSequence = report.sequenceCandidates[0];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Hand-Motion Input Analyzer</Text>
      <Text style={styles.subtitle}>
        Research prototype · probabilistic touch-input estimation
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Data source</Text>
        <Text style={styles.dataSource}>{props.dataSourceLabel}</Text>

        <Text style={styles.groupLabel}>Synthetic cases</Text>
        <View style={styles.caseRow}>
          {cases.map((c) => (
            <Pressable
              key={c.id}
              style={[styles.caseBtn, selectedCaseId === c.id && styles.caseBtnActive]}
              onPress={() => props.onSelectCase(c.id)}
            >
              <Text
                style={[
                  styles.caseText,
                  selectedCaseId === c.id && styles.caseTextActive,
                ]}
              >
                {c.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.groupLabel}>Bundled MediaPipe samples (one-tap)</Text>
        <View style={styles.caseRow}>
          {bundledSamples.map((s) => (
            <Pressable
              key={s.id}
              style={[styles.caseBtn, selectedBundledId === s.id && styles.caseBtnActive]}
              onPress={() => props.onSelectBundled(s.id)}
            >
              <Text
                style={[
                  styles.caseText,
                  selectedBundledId === s.id && styles.caseTextActive,
                ]}
              >
                {s.label} → {s.expected}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable style={styles.loadBtn} onPress={props.onPickKeypoints}>
          <Text style={styles.loadBtnText}>＋ Load keypoints / video export…</Text>
        </Pressable>
        <Text style={styles.hint}>
          Accepts MediaPipe Hand Landmarker JSON or raw HandFrameSample JSON via the
          open-source adapter layer.
        </Text>
      </View>

      <CalibrationPanel
        mode={mode}
        config={config}
        onModeChange={props.onModeChange}
        onConfigChange={props.onConfigChange}
      />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Overview</Text>
        <GridOverlayView
          mode={mode}
          config={config}
          kinematics={report.kinematics}
          touches={report.touches}
          patternNodes={topPattern?.nodes}
          size={300}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Summary</Text>
        <SummaryRow label="Mode" value={mode} />
        <SummaryRow label="Duration" value={`${report.durationMs} ms`} />
        <SummaryRow label="Frames" value={String(report.kinematics.length)} />
        <SummaryRow label="Detected touches" value={String(report.touches.length)} />
        {topSequence && (
          <SummaryRow
            label="Top PIN"
            value={`${topSequence.sequence} (${(topSequence.probability * 100).toFixed(1)}%)`}
          />
        )}
        {topPattern && (
          <SummaryRow
            label="Top pattern"
            value={`${topPattern.patternString} (${(topPattern.probability * 100).toFixed(1)}%)`}
          />
        )}
      </View>

      {report.warnings.length > 0 && (
        <View style={[styles.card, styles.warnCard]}>
          <Text style={styles.cardTitle}>Warnings</Text>
          {report.warnings.map((w, i) => (
            <Text key={i} style={styles.warnText}>
              • {w}
            </Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#010409' },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  h1: { color: '#f0f6fc', fontSize: 22, fontWeight: '700' },
  subtitle: { color: '#8b949e', fontSize: 13, marginTop: -8 },
  card: {
    backgroundColor: '#161b22',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#21262d',
  },
  warnCard: { borderColor: '#9e6a03' },
  cardTitle: { color: '#f0f6fc', fontSize: 15, fontWeight: '600', marginBottom: 10 },
  dataSource: { color: '#58a6ff', fontSize: 13, marginBottom: 10 },
  groupLabel: { color: '#8b949e', fontSize: 12, marginTop: 6, marginBottom: 6 },
  caseRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  caseBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#21262d',
  },
  caseBtnActive: { backgroundColor: '#1f6feb' },
  caseText: { color: '#8b949e', fontSize: 12 },
  caseTextActive: { color: '#ffffff' },
  loadBtn: {
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#21262d',
    alignItems: 'center',
  },
  loadBtnText: { color: '#58a6ff', fontSize: 13, fontWeight: '600' },
  hint: { color: '#6e7681', fontSize: 11, marginTop: 8 },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  summaryLabel: { color: '#8b949e', fontSize: 13 },
  summaryValue: { color: '#f0f6fc', fontSize: 13, fontWeight: '600' },
  warnText: { color: '#e3b341', fontSize: 12, marginBottom: 4 },
});

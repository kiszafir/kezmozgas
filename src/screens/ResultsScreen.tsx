/**
 * Results screen: the ranked Top-K candidate list plus a JSON export of the
 * full analysis report (copy to clipboard / inspect).
 */

import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert } from 'react-native';
import { AnalysisReport } from '../types/analysis';
import { CandidateListCard } from '../components/CandidateListCard';

export interface ResultsScreenProps {
  report: AnalysisReport;
}

/** Build a compact, serializable view of the report for export. */
function toExportJson(report: AnalysisReport): string {
  const compact = {
    mode: report.mode,
    durationMs: report.durationMs,
    frameCount: report.kinematics.length,
    touches: report.touches.map((t) => ({
      id: t.id,
      peakTimeMs: t.peakTimeMs,
      position: t.position,
      confidence: Number(t.confidence.toFixed(4)),
      triggers: t.triggers,
      topZones: t.zoneWeights.slice(0, 3).map((z) => ({
        key: z.key,
        weight: Number(z.weight.toFixed(4)),
      })),
    })),
    sequenceCandidates: report.sequenceCandidates.map((c) => ({
      sequence: c.sequence,
      probability: Number(c.probability.toFixed(4)),
      breakdown: c.breakdown,
    })),
    patternCandidates: report.patternCandidates.map((c) => ({
      patternString: c.patternString,
      nodes: c.nodes,
      inferredIntermediates: c.inferredIntermediates,
      probability: Number(c.probability.toFixed(4)),
    })),
    diagnostics: {
      worstStep: report.diagnostics.worstStep,
      meanZoneEntropy: Number(report.diagnostics.meanZoneEntropy.toFixed(4)),
      meanOcclusionRisk: Number(report.diagnostics.meanOcclusionRisk.toFixed(4)),
      perTouch: report.diagnostics.perTouch.map((d) => ({
        step: d.step,
        topKey: d.topKey,
        zoneEntropy: Number(d.zoneEntropy.toFixed(4)),
        topZoneMargin: Number(d.topZoneMargin.toFixed(4)),
        occlusionRisk: Number(d.occlusionRisk.toFixed(4)),
        uncertainty: Number(d.uncertainty.toFixed(4)),
      })),
      notes: report.diagnostics.notes,
    },
    warnings: report.warnings,
  };
  return JSON.stringify(compact, null, 2);
}

export function ResultsScreen({ report }: ResultsScreenProps): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const json = toExportJson(report);

  const copy = async (): Promise<void> => {
    try {
      // Dynamically imported so the core logic/tests need no native module.
      const Clipboard = await import('expo-clipboard');
      await Clipboard.setStringAsync(json);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      Alert.alert('Clipboard unavailable', 'Copy the JSON manually from the panel below.');
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Results</Text>

      <CandidateListCard
        title={report.mode === 'PATTERN_3X3' ? 'Pattern candidates' : 'PIN candidates'}
        sequenceCandidates={report.sequenceCandidates}
        patternCandidates={report.patternCandidates}
      />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Diagnostics</Text>
        {report.diagnostics.perTouch.length === 0 ? (
          <Text style={styles.diagEmpty}>No touches to diagnose.</Text>
        ) : (
          <>
            <View style={styles.diagSummary}>
              <Text style={styles.diagSummaryText}>
                Weakest step: {report.diagnostics.worstStep}
              </Text>
              <Text style={styles.diagSummaryText}>
                mean entropy {(report.diagnostics.meanZoneEntropy * 100).toFixed(0)}% ·
                occlusion {(report.diagnostics.meanOcclusionRisk * 100).toFixed(0)}%
              </Text>
            </View>
            {report.diagnostics.perTouch.map((d) => {
              const worst = d.step === report.diagnostics.worstStep;
              return (
                <View key={d.touchId} style={styles.diagRow}>
                  <Text style={[styles.diagStep, worst && styles.diagWorst]}>
                    #{d.step} “{d.topKey}”
                  </Text>
                  <Text style={styles.diagMetric}>
                    uncert {(d.uncertainty * 100).toFixed(0)}%
                  </Text>
                  <Text style={styles.diagMetric}>
                    margin {(d.topZoneMargin * 100).toFixed(0)}%
                  </Text>
                  <Text style={styles.diagMetric}>
                    occl {(d.occlusionRisk * 100).toFixed(0)}%
                  </Text>
                </View>
              );
            })}
            {report.diagnostics.notes.map((n, i) => (
              <Text key={i} style={styles.diagNote}>
                • {n}
              </Text>
            ))}
          </>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.exportHeader}>
          <Text style={styles.cardTitle}>JSON export</Text>
          <Pressable style={styles.copyBtn} onPress={copy}>
            <Text style={styles.copyBtnText}>{copied ? '✓ Copied' : 'Copy JSON'}</Text>
          </Pressable>
        </View>
        <ScrollView horizontal style={styles.jsonScroll}>
          <Text style={styles.json}>{json}</Text>
        </ScrollView>
      </View>
    </ScrollView>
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
  cardTitle: { color: '#f0f6fc', fontSize: 15, fontWeight: '600' },
  exportHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  copyBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#238636',
  },
  copyBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
  jsonScroll: { maxHeight: 360, backgroundColor: '#0d1117', borderRadius: 8, padding: 10 },
  json: { color: '#8b949e', fontSize: 11, fontFamily: 'monospace' },
  diagEmpty: { color: '#8b949e', fontStyle: 'italic' },
  diagSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  diagSummaryText: { color: '#c9d1d9', fontSize: 12 },
  diagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#21262d',
  },
  diagStep: { color: '#f0f6fc', fontSize: 13, fontWeight: '600', flex: 1 },
  diagWorst: { color: '#e3b341' },
  diagMetric: { color: '#8b949e', fontSize: 11, width: 86, textAlign: 'right' },
  diagNote: { color: '#6e7681', fontSize: 11, marginTop: 6 },
});

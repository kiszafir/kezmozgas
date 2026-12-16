/**
 * Renders a Top-K ranked candidate list (PIN sequences or 3x3 patterns) with
 * probability bars and a per-candidate score breakdown.
 */

import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { PatternCandidate, SequenceCandidate } from '../types/analysis';

interface Props {
  title: string;
  sequenceCandidates?: SequenceCandidate[];
  patternCandidates?: PatternCandidate[];
}

function ProbabilityBar({ value }: { value: number }): React.ReactElement {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${pct}%` }]} />
    </View>
  );
}

export function CandidateListCard({
  title,
  sequenceCandidates,
  patternCandidates,
}: Props): React.ReactElement {
  const hasSeq = !!sequenceCandidates && sequenceCandidates.length > 0;
  const hasPat = !!patternCandidates && patternCandidates.length > 0;

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {!hasSeq && !hasPat && (
        <Text style={styles.empty}>No candidates for the current recording.</Text>
      )}

      <ScrollView style={styles.list}>
        {hasSeq &&
          sequenceCandidates!.map((c, i) => (
            <View key={`s${i}`} style={styles.row}>
              <View style={styles.rowHeader}>
                <Text style={styles.rank}>#{i + 1}</Text>
                <Text style={styles.value}>{c.sequence}</Text>
                <Text style={styles.prob}>{(c.probability * 100).toFixed(1)}%</Text>
              </View>
              <ProbabilityBar value={c.probability} />
              <Text style={styles.breakdown}>
                zone {c.breakdown.zoneScore.toFixed(2)} · timing{' '}
                {c.breakdown.timingScore.toFixed(2)} · motion{' '}
                {c.breakdown.motionConsistencyScore.toFixed(2)} · calib{' '}
                {c.breakdown.calibrationAdjustment.toFixed(2)}
              </Text>
            </View>
          ))}

        {hasPat &&
          patternCandidates!.map((c, i) => (
            <View key={`p${i}`} style={styles.row}>
              <View style={styles.rowHeader}>
                <Text style={styles.rank}>#{i + 1}</Text>
                <Text style={styles.value}>{c.patternString}</Text>
                <Text style={styles.prob}>{(c.probability * 100).toFixed(1)}%</Text>
              </View>
              <ProbabilityBar value={c.probability} />
              <Text style={styles.breakdown}>
                nodes {c.nodes.length}
                {c.inferredIntermediates.length > 0
                  ? ` · inferred [${c.inferredIntermediates.join(', ')}]`
                  : ''}
              </Text>
            </View>
          ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#161b22',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#21262d',
  },
  cardTitle: { color: '#f0f6fc', fontSize: 15, fontWeight: '600', marginBottom: 10 },
  empty: { color: '#8b949e', fontStyle: 'italic' },
  list: { maxHeight: 320 },
  row: { marginBottom: 12 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  rank: { color: '#8b949e', width: 32, fontSize: 13 },
  value: {
    color: '#f0f6fc',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
    letterSpacing: 2,
  },
  prob: { color: '#3fb950', fontSize: 13, fontWeight: '600' },
  barTrack: {
    height: 6,
    backgroundColor: '#21262d',
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: { height: 6, backgroundColor: '#58a6ff' },
  breakdown: { color: '#6e7681', fontSize: 11, marginTop: 4 },
});

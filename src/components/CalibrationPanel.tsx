/**
 * Interactive calibration / viewpoint controls. Lets the researcher pick the
 * input mode and adjust the {@link ViewpointConfig} used by the pipeline.
 */

import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { InputMode, ViewpointConfig } from '../types/analysis';

interface Props {
  mode: InputMode;
  config: ViewpointConfig;
  onModeChange: (mode: InputMode) => void;
  onConfigChange: (config: ViewpointConfig) => void;
}

const MODES: InputMode[] = ['PIN_4', 'PIN_6', 'PATTERN_3X3'];

function Stepper({
  label,
  display,
  onDec,
  onInc,
}: {
  label: string;
  display: string;
  onDec: () => void;
  onInc: () => void;
}): React.ReactElement {
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        <Pressable style={styles.stepBtn} onPress={onDec}>
          <Text style={styles.stepBtnText}>â’</Text>
        </Pressable>
        <Text style={styles.stepperValue}>{display}</Text>
        <Pressable style={styles.stepBtn} onPress={onInc}>
          <Text style={styles.stepBtnText}>ďĽ‹</Text>
        </Pressable>
      </View>
    </View>
  );
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function CalibrationPanel({
  mode,
  config,
  onModeChange,
  onConfigChange,
}: Props): React.ReactElement {
  const set = (patch: Partial<ViewpointConfig>): void =>
    onConfigChange({ ...config, ...patch });

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Calibration</Text>

      <Text style={styles.sectionLabel}>Input mode</Text>
      <View style={styles.modeRow}>
        {MODES.map((m) => (
          <Pressable
            key={m}
            style={[styles.modeBtn, mode === m && styles.modeBtnActive]}
            onPress={() => onModeChange(m)}
          >
            <Text style={[styles.modeText, mode === m && styles.modeTextActive]}>
              {m}
            </Text>
          </Pressable>
        ))}
      </View>

      <Pressable
        style={styles.toggleRow}
        onPress={() => set({ mirrorHorizontal: !config.mirrorHorizontal })}
      >
        <Text style={styles.stepperLabel}>Mirror horizontal</Text>
        <View style={[styles.toggle, config.mirrorHorizontal && styles.toggleOn]}>
          <Text style={styles.toggleText}>{config.mirrorHorizontal ? 'ON' : 'OFF'}</Text>
        </View>
      </Pressable>

      <Stepper
        label="Tilt angle"
        display={`${config.tiltAngleDeg}Â°`}
        onDec={() => set({ tiltAngleDeg: clamp(config.tiltAngleDeg - 5, -45, 45) })}
        onInc={() => set({ tiltAngleDeg: clamp(config.tiltAngleDeg + 5, -45, 45) })}
      />
      <Stepper
        label="Occlusion weight"
        display={config.occlusionWeight.toFixed(2)}
        onDec={() => set({ occlusionWeight: clamp(config.occlusionWeight - 0.1, 0, 1) })}
        onInc={() => set({ occlusionWeight: clamp(config.occlusionWeight + 0.1, 0, 1) })}
      />
      <Stepper
        label="Min touch confidence"
        display={config.minTouchConfidence.toFixed(2)}
        onDec={() =>
          set({ minTouchConfidence: clamp(config.minTouchConfidence - 0.05, 0, 1) })
        }
        onInc={() =>
          set({ minTouchConfidence: clamp(config.minTouchConfidence + 0.05, 0, 1) })
        }
      />
      <Stepper
        label="Top-K"
        display={String(config.topK)}
        onDec={() => set({ topK: clamp(config.topK - 5, 5, 50) })}
        onInc={() => set({ topK: clamp(config.topK + 5, 5, 50) })}
      />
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
  sectionLabel: { color: '#8b949e', fontSize: 12, marginBottom: 6 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  modeBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#21262d',
  },
  modeBtnActive: { backgroundColor: '#1f6feb' },
  modeText: { color: '#8b949e', fontSize: 12, fontWeight: '600' },
  modeTextActive: { color: '#ffffff' },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  toggle: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#21262d',
  },
  toggleOn: { backgroundColor: '#238636' },
  toggleText: { color: '#f0f6fc', fontSize: 11, fontWeight: '700' },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  stepperLabel: { color: '#c9d1d9', fontSize: 13 },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#21262d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { color: '#f0f6fc', fontSize: 16, fontWeight: '700' },
  stepperValue: { color: '#f0f6fc', fontSize: 13, minWidth: 48, textAlign: 'center' },
});


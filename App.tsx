/**
 * App root: owns the analysis state (data source, mode, calibration), runs the
 * pipeline, and switches between the Analyzer, Trajectory and Results screens.
 */

import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, SafeAreaView, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { analyze } from './src/pipeline/analyzerEngine';
import { SYNTHETIC_CASES, getSyntheticCase } from './src/simulation/syntheticCases';
import { BUNDLED_SAMPLES, getBundledSample } from './src/simulation/bundledSamples';
import { HandFrameSample, InputMode, ViewpointConfig } from './src/types/analysis';
import { importKeypoints } from './src/adapters/keypointImport';
import { AnalyzerScreen } from './src/screens/AnalyzerScreen';
import { TrajectoryScreen } from './src/screens/TrajectoryScreen';
import { ResultsScreen } from './src/screens/ResultsScreen';

type Tab = 'analyzer' | 'trajectory' | 'results';

const DEFAULT_CASE = SYNTHETIC_CASES[0];

export default function App(): React.ReactElement {
  const [tab, setTab] = useState<Tab>('analyzer');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(DEFAULT_CASE.id);
  const [selectedBundledId, setSelectedBundledId] = useState<string | null>(null);
  const [mode, setMode] = useState<InputMode>(DEFAULT_CASE.mode);
  const [config, setConfig] = useState<ViewpointConfig>(DEFAULT_CASE.config);
  const [customSamples, setCustomSamples] = useState<HandFrameSample[] | null>(null);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>(DEFAULT_CASE.label);

  const samples: HandFrameSample[] = useMemo(() => {
    if (customSamples) return customSamples;
    const c = selectedCaseId ? getSyntheticCase(selectedCaseId) : undefined;
    return (c ?? DEFAULT_CASE).samples;
  }, [customSamples, selectedCaseId]);

  const report = useMemo(() => analyze(samples, config, mode), [samples, config, mode]);

  const handleSelectCase = (id: string): void => {
    const c = getSyntheticCase(id);
    if (!c) return;
    setSelectedCaseId(id);
    setSelectedBundledId(null);
    setCustomSamples(null);
    setMode(c.mode);
    setConfig(c.config);
    setDataSourceLabel(c.label);
  };

  const handleSelectBundled = (id: string): void => {
    const s = getBundledSample(id);
    if (!s) return;
    setSelectedBundledId(id);
    setSelectedCaseId(null);
    setCustomSamples(s.samples);
    setMode(s.mode);
    setConfig(s.config);
    setDataSourceLabel(`${s.label} → ${s.expected}`);
  };

  const handlePickKeypoints = async (): Promise<void> => {
    try {
      const Picker = await import('expo-document-picker');
      const res = await Picker.getDocumentAsync({
        type: ['application/json', 'text/csv', 'text/comma-separated-values', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const asset = res.assets[0];
      const text = await (await fetch(asset.uri)).text();

      const trimmed = text.trimStart();
      const isCsv =
        /\.csv$/i.test(asset.name) ||
        (!/\.json$/i.test(asset.name) && trimmed[0] !== '[' && trimmed[0] !== '{');
      const result = isCsv
        ? importKeypoints({ csv: text })
        : importKeypoints({ json: JSON.parse(text) });

      setCustomSamples(result.samples);
      setSelectedCaseId(null);
      setSelectedBundledId(null);
      const extra =
        `${result.samples.length} frames, ${result.meta.coordinateSpace}` +
        (result.meta.filledFrames > 0 ? `, +${result.meta.filledFrames} filled` : '') +
        (result.meta.mirrored ? ', mirrored' : '');
      setDataSourceLabel(`Loaded: ${asset.name} (${extra})`);
      if (result.warnings.length > 0) {
        Alert.alert('Loaded with warnings', result.warnings.slice(0, 5).join('\n'));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      Alert.alert('Could not load keypoints', message);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.body}>
        {tab === 'analyzer' && (
          <AnalyzerScreen
            mode={mode}
            config={config}
            report={report}
            cases={SYNTHETIC_CASES}
            bundledSamples={BUNDLED_SAMPLES}
            selectedCaseId={selectedCaseId}
            selectedBundledId={selectedBundledId}
            dataSourceLabel={dataSourceLabel}
            onSelectCase={handleSelectCase}
            onSelectBundled={handleSelectBundled}
            onModeChange={setMode}
            onConfigChange={setConfig}
            onPickKeypoints={handlePickKeypoints}
          />
        )}
        {tab === 'trajectory' && (
          <TrajectoryScreen report={report} mode={mode} config={config} />
        )}
        {tab === 'results' && <ResultsScreen report={report} />}
      </View>

      <View style={styles.tabBar}>
        <TabButton label="Analyzer" active={tab === 'analyzer'} onPress={() => setTab('analyzer')} />
        <TabButton
          label="Trajectory"
          active={tab === 'trajectory'}
          onPress={() => setTab('trajectory')}
        />
        <TabButton label="Results" active={tab === 'results'} onPress={() => setTab('results')} />
      </View>
    </SafeAreaView>
  );
}

function TabButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable style={styles.tabBtn} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
      {active && <View style={styles.tabIndicator} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#010409' },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#21262d',
    backgroundColor: '#0d1117',
    paddingVertical: 10,
  },
  tabBtn: { flex: 1, alignItems: 'center' },
  tabText: { color: '#8b949e', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#58a6ff' },
  tabIndicator: {
    marginTop: 4,
    width: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#58a6ff',
  },
});

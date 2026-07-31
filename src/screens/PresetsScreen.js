import { useState } from 'react';
import { StyleSheet, Text, View, Pressable, TextInput, Alert } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { usePlotter } from '../context/PlotterContext';
import { PRESETS } from '../drawing/presets';
import { mmStrokesToCommands, strokeToSvgPath } from '../drawing/paths';

// Paper is 100x100mm; we center every preset at (50, 50).
const PAPER = 100;
const CENTER = PAPER / 2;

export default function PresetsScreen() {
  const { connected, sendCommand, progress } = usePlotter();
  const [sizeInput, setSizeInput] = useState('50');
  const [selectedKey, setSelectedKey] = useState(PRESETS[0].key);

  const selected = PRESETS.find(p => p.key === selectedKey);
  const size = parseSize(sizeInput);
  const strokes = size ? selected.generate(CENTER, CENTER, size) : [];

  // Flip Y for on-screen preview (screen Y goes down; plotter Y goes up).
  const previewStrokes = strokes.map(s => ({
    points: s.points.map(p => ({ x: p.x, y: PAPER - p.y })),
  }));

  function plot() {
    if (!connected) {
      Alert.alert('Not connected', 'Connect to the plotter first.');
      return;
    }
    if (!size) {
      Alert.alert('Invalid size', `Enter a number between 5 and ${PAPER} mm.`);
      return;
    }
    const cmds = mmStrokesToCommands(strokes);
    Alert.alert(
      'Send to plotter?',
      `Plot a ${selected.name.toLowerCase()} at ${size} mm? (${cmds.length} commands)`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Plot', onPress: () => sendCommand(cmds) },
      ]
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Presets</Text>
        <Text style={styles.info}>
          {selected.name} · {size ? `${size} mm` : 'set size'}
          {progress ? `  ·  ${progress.sent}/${progress.total}` : ''}
        </Text>

        <View style={styles.sizeRow}>
          <Text style={styles.sizeLabel}>Size</Text>
          <TextInput
            style={styles.sizeInput}
            value={sizeInput}
            onChangeText={setSizeInput}
            keyboardType="numeric"
            maxLength={4}
          />
          <Text style={styles.sizeUnit}>mm</Text>
        </View>
      </View>

      {/* Preview canvas */}
      <View style={styles.canvasWrap}>
        <View style={styles.paperLabel}>
          <Text style={styles.paperLabelText}>100 × 100 mm paper</Text>
        </View>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
          {/* Paper outline */}
          <Rect x="0" y="0" width="100" height="100" fill="none" stroke="#30363d" strokeWidth="0.4" />
          {previewStrokes.map((s, i) => (
            <Path
              key={i}
              d={strokeToSvgPath(s.points)}
              stroke="#00f0ff"
              strokeWidth="0.6"
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
        </Svg>
      </View>

      {/* Plot button */}
      <View style={styles.plotWrap}>
        <Pressable style={styles.plotBtn} onPress={plot}>
          <Text style={styles.plotBtnText}>
            Plot {selected.name}
          </Text>
        </Pressable>
      </View>

      {/* Bottom row of tiny preset icons */}
      <View style={styles.presetRow}>
        {PRESETS.map(preset => {
          const isActive = preset.key === selectedKey;
          const previewPoints = preset.generate(50, 50, 80).map(s => ({
            points: s.points.map(p => ({ x: p.x, y: 100 - p.y })),
          }));
          return (
            <Pressable
              key={preset.key}
              style={[styles.presetChip, isActive && styles.presetChipActive]}
              onPress={() => setSelectedKey(preset.key)}
            >
              <Svg width={36} height={36} viewBox="0 0 100 100">
                {previewPoints.map((s, i) => (
                  <Path
                    key={i}
                    d={strokeToSvgPath(s.points)}
                    stroke={isActive ? '#0d1117' : '#00f0ff'}
                    strokeWidth={4}
                    fill="none"
                    strokeLinejoin="round"
                  />
                ))}
              </Svg>
              <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                {preset.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function parseSize(input) {
  const n = parseFloat(input);
  if (isNaN(n) || n < 5 || n > PAPER) return null;
  return n;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0d1117',
  },
  header: {
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  title: { color: '#e6edf3', fontSize: 28, fontWeight: '700', marginBottom: 4 },
  info: {
    color: '#8b949e',
    fontSize: 13,
    marginBottom: 12,
    fontVariant: ['tabular-nums'],
  },

  sizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161b22',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  sizeLabel: { color: '#8b949e', fontSize: 14, marginRight: 12 },
  sizeInput: {
    flex: 1,
    color: '#e6edf3',
    fontSize: 18,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  sizeUnit: { color: '#8b949e', fontSize: 14 },

  canvasWrap: {
    flex: 1,
    margin: 20,
    marginTop: 8,
    backgroundColor: '#161b22',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#30363d',
    overflow: 'hidden',
  },
  paperLabel: {
    position: 'absolute',
    top: 8,
    left: 12,
    zIndex: 1,
  },
  paperLabelText: {
    color: '#6b7280',
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },

  plotWrap: {
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  plotBtn: {
    backgroundColor: '#00f0ff',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  plotBtnText: { color: '#0d1117', fontSize: 16, fontWeight: '700' },

  presetRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  presetChip: {
    flex: 1,
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  presetChipActive: {
    backgroundColor: '#00f0ff',
    borderColor: '#00f0ff',
  },
  chipText: {
    color: '#8b949e',
    fontSize: 11,
    marginTop: 2,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#0d1117',
  },
});

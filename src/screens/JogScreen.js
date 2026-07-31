import { useState } from 'react';
import { StyleSheet, Text, View, Pressable, ScrollView } from 'react-native';
import Svg, { Rect, Circle, Line } from 'react-native-svg';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { usePlotter } from '../context/PlotterContext';

const STEP_SIZES = [1, 5, 10];

export default function JogScreen() {
  const { connected, position, penDown, moveTo, setPen, home } = usePlotter();
  const [step, setStep] = useState(5);
  const tabBarHeight = useBottomTabBarHeight();

  function jog(dx, dy) {
    moveTo(position.x + dx, position.y + dy);
  }

  if (!connected) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.notConnected}>Not connected</Text>
        <Text style={styles.hint}>Go to the Connect tab first</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: tabBarHeight + 24 }}>
      <Text style={styles.title}>Jog</Text>

      {/* Paper preview with pen position dot */}
      <View style={styles.paperCard}>
        <Svg width="100%" height={140} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
          {/* Paper outline */}
          <Rect x="0.5" y="0.5" width="99" height="99" fill="none" stroke="#30363d" strokeWidth="0.5" />
          {/* Center crosshair — helps show origin */}
          <Line x1="50" y1="0" x2="50" y2="100" stroke="#21262d" strokeWidth="0.3" strokeDasharray="2,2" />
          <Line x1="0" y1="50" x2="100" y2="50" stroke="#21262d" strokeWidth="0.3" strokeDasharray="2,2" />
          {/* Pen dot — flipped Y (plotter Y up, SVG Y down) */}
          <Circle
            cx={position.x}
            cy={100 - position.y}
            r={penDown ? 3 : 2.5}
            fill={penDown ? '#00e676' : 'transparent'}
            stroke={penDown ? '#00e676' : '#00f0ff'}
            strokeWidth={penDown ? 0 : 1}
          />
        </Svg>
      </View>

      {/* Position display */}
      <View style={styles.posCard}>
        <View style={styles.posRow}>
          <Text style={styles.posLabel}>X</Text>
          <Text style={styles.posValue}>{position.x.toFixed(1)} mm</Text>
        </View>
        <View style={styles.posRow}>
          <Text style={styles.posLabel}>Y</Text>
          <Text style={styles.posValue}>{position.y.toFixed(1)} mm</Text>
        </View>
        <View style={styles.posRow}>
          <Text style={styles.posLabel}>Pen</Text>
          <Text style={[styles.posValue, penDown ? styles.penDown : styles.penUp]}>
            {penDown ? 'DOWN' : 'UP'}
          </Text>
        </View>
      </View>

      {/* Step size selector */}
      <Text style={styles.sectionLabel}>Step size</Text>
      <View style={styles.stepRow}>
        {STEP_SIZES.map(s => (
          <Pressable
            key={s}
            style={[styles.stepBtn, s === step && styles.stepBtnActive]}
            onPress={() => setStep(s)}
          >
            <Text style={[styles.stepText, s === step && styles.stepTextActive]}>
              {s} mm
            </Text>
          </Pressable>
        ))}
      </View>

      {/* D-pad */}
      <View style={styles.dpad}>
        <View style={styles.dpadRow}>
          <View style={styles.dpadSpacer} />
          <Pressable style={styles.arrow} onPress={() => jog(0, step)}>
            <Text style={styles.arrowText}>↑</Text>
          </Pressable>
          <View style={styles.dpadSpacer} />
        </View>
        <View style={styles.dpadRow}>
          <Pressable style={styles.arrow} onPress={() => jog(-step, 0)}>
            <Text style={styles.arrowText}>←</Text>
          </Pressable>
          <Pressable style={[styles.arrow, styles.homeBtn]} onPress={home}>
            <Text style={styles.homeText}>⌂</Text>
          </Pressable>
          <Pressable style={styles.arrow} onPress={() => jog(step, 0)}>
            <Text style={styles.arrowText}>→</Text>
          </Pressable>
        </View>
        <View style={styles.dpadRow}>
          <View style={styles.dpadSpacer} />
          <Pressable style={styles.arrow} onPress={() => jog(0, -step)}>
            <Text style={styles.arrowText}>↓</Text>
          </Pressable>
          <View style={styles.dpadSpacer} />
        </View>
      </View>

      {/* Pen toggle */}
      <Pressable
        style={[styles.penBtn, penDown && styles.penBtnDown]}
        onPress={() => setPen(!penDown)}
      >
        <Text style={styles.penBtnText}>
          {penDown ? 'Lift pen' : 'Lower pen'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0d1117',
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  center: { justifyContent: 'center', alignItems: 'center' },
  notConnected: { color: '#e6edf3', fontSize: 20, marginBottom: 8 },
  hint: { color: '#8b949e', fontSize: 14 },
  title: { color: '#e6edf3', fontSize: 28, fontWeight: '700', marginBottom: 12 },

  paperCard: {
    backgroundColor: '#161b22',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#30363d',
    padding: 12,
    marginBottom: 12,
  },

  posCard: {
    backgroundColor: '#161b22',
    borderRadius: 8,
    padding: 16,
    marginBottom: 20,
  },
  posRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  posLabel: { color: '#8b949e', fontSize: 14 },
  posValue: {
    color: '#e6edf3',
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  penUp: { color: '#8b949e' },
  penDown: { color: '#00e676' },

  sectionLabel: {
    color: '#8b949e',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  stepRow: { flexDirection: 'row', marginBottom: 20 },
  stepBtn: {
    flex: 1,
    backgroundColor: '#161b22',
    borderRadius: 8,
    paddingVertical: 12,
    marginRight: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#30363d',
  },
  stepBtnActive: {
    backgroundColor: '#00f0ff',
    borderColor: '#00f0ff',
  },
  stepText: { color: '#8b949e', fontSize: 14 },
  stepTextActive: { color: '#0d1117', fontWeight: '700' },

  dpad: { alignItems: 'center', marginBottom: 24 },
  dpadRow: { flexDirection: 'row' },
  dpadSpacer: { width: 72, height: 72, margin: 4 },
  arrow: {
    width: 72,
    height: 72,
    backgroundColor: '#161b22',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    margin: 4,
    borderWidth: 1,
    borderColor: '#30363d',
  },
  arrowText: { color: '#00f0ff', fontSize: 32, fontWeight: '600' },
  homeBtn: { backgroundColor: '#0d1117' },
  homeText: { color: '#8b949e', fontSize: 28 },

  penBtn: {
    backgroundColor: '#161b22',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#30363d',
  },
  penBtnDown: {
    backgroundColor: '#00e676',
    borderColor: '#00e676',
  },
  penBtnText: { color: '#e6edf3', fontSize: 16, fontWeight: '600' },
});

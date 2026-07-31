import { useState, useRef } from 'react';
import { StyleSheet, Text, View, Pressable, Alert } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { usePlotter } from '../context/PlotterContext';
import { samplePoint, strokeToSvgPath, strokesToCommands, countPoints } from '../drawing/paths';

export default function DrawScreen() {
  const { connected, sendCommand, progress } = usePlotter();
  const [strokes, setStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const canvasOriginRef = useRef({ x: 0, y: 0 });

  function handleLayout(e) {
    const { width, height } = e.nativeEvent.layout;
    setCanvasSize({ width, height });
    e.target.measure((_x, _y, _w, _h, pageX, pageY) => {
      canvasOriginRef.current = { x: pageX, y: pageY };
    });
  }

  function toLocal(e) {
    const t = e.nativeEvent.touches[0] || e.nativeEvent;
    return {
      x: t.pageX - canvasOriginRef.current.x,
      y: t.pageY - canvasOriginRef.current.y,
    };
  }

  function handleTouchStart(e) {
    const p = toLocal(e);
    setCurrentStroke({ points: [{ x: p.x, y: p.y }] });
  }

  function handleTouchMove(e) {
    if (!currentStroke) return;
    const p = toLocal(e);
    const next = samplePoint(currentStroke.points, p.x, p.y);
    if (next !== currentStroke.points) {
      setCurrentStroke({ points: next });
    }
  }

  function handleTouchEnd() {
    if (!currentStroke) return;
    if (currentStroke.points.length >= 2) {
      setStrokes(prev => [...prev, currentStroke]);
    }
    setCurrentStroke(null);
  }

  function clearAll() {
    setStrokes([]);
    setCurrentStroke(null);
  }

  function plot() {
    if (!connected) {
      Alert.alert('Not connected', 'Connect to the plotter first.');
      return;
    }
    if (strokes.length === 0) {
      Alert.alert('Nothing to plot', 'Draw something first.');
      return;
    }
    const cmds = strokesToCommands(strokes, canvasSize.width, canvasSize.height);
    Alert.alert(
      'Send to plotter?',
      `About to send ${cmds.length} commands (${strokes.length} strokes). You can cancel from the Connect tab while it's running.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Plot', onPress: () => sendCommand(cmds) },
      ]
    );
  }

  const totalPoints = countPoints(strokes) + (currentStroke?.points.length ?? 0);
  const allStrokes = currentStroke ? [...strokes, currentStroke] : strokes;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Draw</Text>
      <Text style={styles.info}>
        {strokes.length} strokes · {totalPoints} points
        {progress ? `  ·  plotting ${progress.sent}/${progress.total}` : ''}
      </Text>

      <View
        style={styles.canvas}
        onLayout={handleLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleTouchStart}
        onResponderMove={handleTouchMove}
        onResponderRelease={handleTouchEnd}
        onResponderTerminate={handleTouchEnd}
      >
        <Svg width={canvasSize.width} height={canvasSize.height}>
          {allStrokes.map((s, i) => (
            <Path
              key={i}
              d={strokeToSvgPath(s.points)}
              stroke="#00f0ff"
              strokeWidth={3}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
        </Svg>
      </View>

      <View style={styles.buttonRow}>
        <Pressable style={[styles.button, styles.clearBtn]} onPress={clearAll}>
          <Text style={styles.clearText}>Clear</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.plotBtn]} onPress={plot}>
          <Text style={styles.plotText}>Plot</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0d1117',
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  title: { color: '#e6edf3', fontSize: 28, fontWeight: '700', marginBottom: 4 },
  info: {
    color: '#8b949e',
    fontSize: 13,
    marginBottom: 16,
    fontVariant: ['tabular-nums'],
  },
  canvas: {
    flex: 1,
    backgroundColor: '#161b22',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#30363d',
    overflow: 'hidden',
  },
  buttonRow: {
    flexDirection: 'row',
    paddingVertical: 16,
    gap: 12,
  },
  button: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  clearBtn: {
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
  },
  clearText: { color: '#8b949e', fontSize: 16, fontWeight: '600' },
  plotBtn: { backgroundColor: '#00f0ff' },
  plotText: { color: '#0d1117', fontSize: 16, fontWeight: '700' },
});

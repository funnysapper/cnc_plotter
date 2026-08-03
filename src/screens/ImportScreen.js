import { useState, useRef, useEffect } from 'react';
import { StyleSheet, Text, View, Pressable, Alert, ScrollView, Image, ActivityIndicator } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { WebView } from 'react-native-webview';
import Svg, { Path } from 'react-native-svg';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { usePlotter } from '../context/PlotterContext';
import { buildTracerHtml, fitStrokesToPaper, countTracedPoints } from '../drawing/tracer';
import { mmStrokesToCommands, strokeToSvgPath } from '../drawing/paths';

const THRESHOLDS = [
  { key: 'auto',    label: 'Auto',        value: 0 },   // 0 → Otsu auto-pick
  { key: 'darkest', label: 'Only darkest',value: 90 },
  { key: 'dark',    label: 'Dark',        value: 120 },
  { key: 'balanced',label: 'Balanced',    value: 140 },
  { key: 'light',   label: 'Light',       value: 170 },
  { key: 'all',     label: 'Everything',  value: 200 },
];

export default function ImportScreen() {
  const { connected, sendCommand, progress } = usePlotter();
  const [image, setImage] = useState(null);          // { uri, dataUrl }
  const [tracing, setTracing] = useState(false);
  const [tracedStrokes, setTracedStrokes] = useState(null);
  const [error, setError] = useState(null);
  const [statusLine, setStatusLine] = useState('');
  const [webViewReady, setWebViewReady] = useState(false);
  const [threshold, setThreshold] = useState(0);  // 0 = Auto (Otsu) — best default
  const [mode, setMode] = useState('centerline'); // 'centerline' or 'outline'
  const [webViewKey, setWebViewKey] = useState(0);
  const [binaryPreview, setBinaryPreview] = useState(null);
  const webViewRef = useRef(null);
  const timeoutRef = useRef(null);
  const tabBarHeight = useBottomTabBarHeight();

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  async function pickImage() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to import images.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],   // new API — was MediaTypeOptions.Images
      quality: 0.6,
      base64: true,
      allowsEditing: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const mime = asset.mimeType || 'image/jpeg';
    setImage({
      uri: asset.uri,
      dataUrl: `data:${mime};base64,${asset.base64}`,
    });
    setTracedStrokes(null);
    setError(null);
    setStatusLine('');
    setWebViewReady(false);
  }

  function startTrace() {
    if (!image) return;
    setTracing(true);
    setError(null);
    setTracedStrokes(null);
    setStatusLine('Mounting tracer WebView…');
    setWebViewReady(false);
    // Bump the WebView key to force a fresh mount every trace — without
    // this, the old page is reused and the ready signal never re-fires.
    setWebViewKey(k => k + 1);

    // Large images (or slow CDN loads) can take minutes. Give it 5.
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      setError('Tracing timed out after 5 minutes. Try a smaller image, or check your internet.');
      setTracing(false);
    }, 300000);
  }

  function onWebViewMessage(event) {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'log') {
        console.log('[Tracer]', msg.message);
        setStatusLine(msg.message);
      } else if (msg.type === 'ready') {
        console.log('[Tracer] ready — injecting image');
        setWebViewReady(true);
        setStatusLine('WebView ready — sending image…');
        // Now that the page is loaded and ImageTracer is available,
        // inject the image and kick off the trace.
        const js = `try { window.startTrace(${JSON.stringify(image.dataUrl)}); } catch(e) { window.ReactNativeWebView.postMessage(JSON.stringify({type:'error', error:'inject: '+e.message})); } true;`;
        webViewRef.current?.injectJavaScript(js);
      } else if (msg.type === 'binary-preview') {
        console.log('[Tracer] binary preview received');
        setBinaryPreview(msg.dataUrl);
      } else if (msg.type === 'traced') {
        console.log('[Tracer] traced payload received:', msg.strokes.length, 'strokes,', msg.width, 'x', msg.height);
        const fitted = fitStrokesToPaper(msg.strokes, msg.width, msg.height);
        setTracedStrokes(fitted);
        setTracing(false);
        setStatusLine(`Done · ${fitted.length} strokes`);
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
      } else if (msg.type === 'error') {
        console.log('[Tracer] ERROR:', msg.error);
        setError(msg.error);
        setTracing(false);
        setStatusLine('Error');
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
      }
    } catch (e) {
      console.log('[Tracer] Bad message:', e.message);
      setError('Bad message from tracer: ' + e.message);
      setTracing(false);
    }
  }

  function plot() {
    if (!connected) {
      Alert.alert('Not connected', 'Connect to the plotter first.');
      return;
    }
    if (!tracedStrokes || tracedStrokes.length === 0) {
      Alert.alert('Nothing to plot', 'Pick an image and trace it first.');
      return;
    }
    const cmds = mmStrokesToCommands(tracedStrokes);
    const pts = countTracedPoints(tracedStrokes);
    Alert.alert(
      'Send to plotter?',
      `About to send ${cmds.length} commands (${pts} points across ${tracedStrokes.length} strokes). You can cancel from the Connect tab while it's running.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Plot', onPress: () => sendCommand(cmds) },
      ]
    );
  }

  function reset() {
    setImage(null);
    setTracedStrokes(null);
    setError(null);
    setTracing(false);
    setStatusLine('');
    setWebViewReady(false);
    setBinaryPreview(null);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: tabBarHeight + 32 }}>
      <Text style={styles.title}>Import</Text>
      <Text style={styles.info}>
        Line drawings and logos trace best.
        {progress ? `  ·  plotting ${progress.sent}/${progress.total}` : ''}
      </Text>

      {!image ? (
        <Pressable style={styles.primaryBtn} onPress={pickImage}>
          <Text style={styles.primaryText}>Pick Image</Text>
        </Pressable>
      ) : (
        <>
          <View style={styles.previewCard}>
            <Text style={styles.previewLabel}>Original</Text>
            <Image source={{ uri: image.uri }} style={styles.originalImage} resizeMode="contain" />
          </View>

          {binaryPreview && (
            <View style={styles.previewCard}>
              <Text style={styles.previewLabel}>Binarized (what the tracer sees)</Text>
              <Image source={{ uri: binaryPreview }} style={styles.originalImage} resizeMode="contain" />
            </View>
          )}

          {!tracing && (
            <>
              <Text style={styles.thresholdLabel}>Trace mode</Text>
              <View style={styles.thresholdRow}>
                <Pressable
                  style={[styles.thresholdChip, mode === 'centerline' && styles.thresholdChipActive]}
                  onPress={() => setMode('centerline')}
                >
                  <Text style={[styles.thresholdChipText, mode === 'centerline' && styles.thresholdChipTextActive]}>
                    Centerline
                  </Text>
                  <Text style={[styles.modeSubtext, mode === 'centerline' && styles.modeSubtextActive]}>
                    for sketches
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.thresholdChip, mode === 'outline' && styles.thresholdChipActive]}
                  onPress={() => setMode('outline')}
                >
                  <Text style={[styles.thresholdChipText, mode === 'outline' && styles.thresholdChipTextActive]}>
                    Outline
                  </Text>
                  <Text style={[styles.modeSubtext, mode === 'outline' && styles.modeSubtextActive]}>
                    for logos
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.thresholdLabel}>
                Detail level {threshold === 0 ? '(Auto)' : `(threshold ${threshold})`}
              </Text>
              <View style={styles.thresholdRow}>
                {THRESHOLDS.map(t => {
                  const active = t.value === threshold;
                  return (
                    <Pressable
                      key={t.key}
                      style={[styles.thresholdChip, active && styles.thresholdChipActive]}
                      onPress={() => setThreshold(t.value)}
                    >
                      <Text style={[styles.thresholdChipText, active && styles.thresholdChipTextActive]}>
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.row}>
                <Pressable style={[styles.secondaryBtn, styles.rowBtn]} onPress={reset}>
                  <Text style={styles.secondaryText}>Clear</Text>
                </Pressable>
                <Pressable style={[styles.primaryBtn, styles.rowBtn]} onPress={startTrace}>
                  <Text style={styles.primaryText}>{tracedStrokes ? 'Retry Trace' : 'Trace'}</Text>
                </Pressable>
              </View>
            </>
          )}

          {tracing && (
            <View style={styles.tracingCard}>
              <ActivityIndicator size="large" color="#00f0ff" />
              <Text style={styles.tracingText}>{statusLine || 'Working…'}</Text>
              <Text style={styles.tracingHint}>
                Larger images take longer. Watch the panel below for details.
              </Text>
            </View>
          )}

          {tracedStrokes && (
            <>
              <View style={styles.previewCard}>
                <Text style={styles.previewLabel}>
                  Traced · {tracedStrokes.length} strokes · {countTracedPoints(tracedStrokes)} points
                </Text>
                <TracePreview strokes={tracedStrokes} />
              </View>
              <View style={styles.row}>
                <Pressable style={[styles.secondaryBtn, styles.rowBtn]} onPress={reset}>
                  <Text style={styles.secondaryText}>Clear</Text>
                </Pressable>
                <Pressable style={[styles.primaryBtn, styles.rowBtn]} onPress={plot}>
                  <Text style={styles.primaryText}>Plot</Text>
                </Pressable>
              </View>
            </>
          )}

          {error && (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
        </>
      )}

      {/* Tracer WebView — shown DURING tracing so we can see live status. */}
      {tracing && image && (
        <View style={styles.tracerCard}>
          <Text style={styles.previewLabel}>Tracer log</Text>
          <View style={styles.webViewWrap}>
            <WebView
              key={webViewKey}
              ref={webViewRef}
              source={{ html: buildTracerHtml(image.dataUrl, { threshold, mode }) }}
              onMessage={onWebViewMessage}
              javaScriptEnabled
              domStorageEnabled
              originWhitelist={['*']}
              style={styles.webView}
              onError={(e) => setError('WebView error: ' + e.nativeEvent.description)}
            />
          </View>
        </View>
      )}
    </ScrollView>
  );
}

function TracePreview({ strokes }) {
  const flipped = strokes.map(s => ({
    points: s.points.map(p => ({ x: p.x, y: 100 - p.y })),
  }));

  return (
    <Svg width="100%" height={200} viewBox="0 0 100 100">
      {flipped.map((s, i) => (
        <Path
          key={i}
          d={strokeToSvgPath(s.points)}
          stroke="#00f0ff"
          strokeWidth={0.5}
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
    </Svg>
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
  info: { color: '#8b949e', fontSize: 13, marginBottom: 20 },

  primaryBtn: {
    backgroundColor: '#00f0ff',
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryText: { color: '#0d1117', fontSize: 16, fontWeight: '700' },

  secondaryBtn: {
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryText: { color: '#8b949e', fontSize: 16, fontWeight: '600' },

  row: { flexDirection: 'row', gap: 12 },
  rowBtn: { flex: 1 },

  thresholdLabel: {
    color: '#8b949e',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 4,
    marginBottom: 8,
  },
  thresholdRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 16,
  },
  thresholdChip: {
    flex: 1,
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  thresholdChipActive: {
    backgroundColor: '#00f0ff',
    borderColor: '#00f0ff',
  },
  thresholdChipText: {
    color: '#8b949e',
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  thresholdChipTextActive: {
    color: '#0d1117',
  },
  modeSubtext: {
    color: '#6b7280',
    fontSize: 9,
    marginTop: 2,
    fontStyle: 'italic',
  },
  modeSubtextActive: {
    color: '#0d1117',
  },

  previewCard: {
    backgroundColor: '#161b22',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#30363d',
    padding: 12,
    marginBottom: 16,
  },
  previewLabel: {
    color: '#8b949e',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  originalImage: {
    width: '100%',
    height: 220,
    backgroundColor: '#0d1117',
    borderRadius: 6,
  },

  tracingCard: {
    backgroundColor: '#161b22',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#30363d',
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
  },
  tracingText: {
    color: '#e6edf3',
    fontSize: 14,
    marginTop: 12,
    textAlign: 'center',
  },
  tracingHint: {
    color: '#8b949e',
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
  },

  tracerCard: {
    backgroundColor: '#161b22',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#30363d',
    padding: 12,
    marginBottom: 16,
  },
  webViewWrap: {
    height: 200,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#0d1117',
  },
  webView: { flex: 1, backgroundColor: '#0d1117' },

  errorCard: {
    backgroundColor: '#3d1a1a',
    borderWidth: 1,
    borderColor: '#ff5c5c',
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
  },
  errorText: { color: '#ff5c5c', fontSize: 13 },
});

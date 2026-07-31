import { useRef, useEffect } from 'react';
import { StyleSheet, Text, View, Pressable, ScrollView } from 'react-native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { usePlotter } from '../context/PlotterContext';

export default function ConnectScreen() {
  const { connected, status, logs, progress, connect, disconnect, sendCommand, cancelPlot } = usePlotter();
  const tabBarHeight = useBottomTabBarHeight();
  const logScrollRef = useRef(null);

  // Auto-scroll the log to the bottom whenever a new line arrives.
  useEffect(() => {
    logScrollRef.current?.scrollToEnd({ animated: false });
  }, [logs]);

  return (
    <View style={[styles.container, { paddingBottom: tabBarHeight + 16 }]}>
      <Text style={styles.title}>Connect</Text>
      <Text style={[styles.status, connected && styles.statusOk]}>{status}</Text>

      {!connected ? (
        <Pressable style={styles.button} onPress={connect}>
          <Text style={styles.buttonText}>Connect (mock)</Text>
        </Pressable>
      ) : (
        <>
          {!progress && (
            <Pressable style={styles.button} onPress={() => sendCommand('B')}>
              <Text style={styles.buttonText}>Beep (test connection)</Text>
            </Pressable>
          )}

          {progress && (
            <View style={styles.progressCard}>
              <Text style={styles.progress}>
                Sending: {progress.sent} / {progress.total}
              </Text>
              <Pressable style={styles.cancelBtn} onPress={cancelPlot}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            </View>
          )}

          <Text style={styles.sectionLabel}>Log</Text>
          <ScrollView ref={logScrollRef} style={styles.log}>
            {logs.map((line, i) => (
              <Text key={i} style={styles.logLine}>{line}</Text>
            ))}
          </ScrollView>

          <Pressable style={styles.disconnect} onPress={disconnect}>
            <Text style={styles.disconnectText}>Disconnect</Text>
          </Pressable>
        </>
      )}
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
  status: { color: '#8b949e', fontSize: 14, marginBottom: 24 },
  statusOk: { color: '#00e676' },
  button: {
    backgroundColor: '#00f0ff',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 16,
  },
  buttonText: { color: '#0d1117', fontSize: 16, fontWeight: '600' },

  progressCard: {
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#00f0ff',
    borderRadius: 8,
    padding: 14,
    marginBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progress: {
    color: '#00f0ff',
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  cancelBtn: {
    backgroundColor: '#3d1a1a',
    borderWidth: 1,
    borderColor: '#ff5c5c',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  cancelText: { color: '#ff5c5c', fontSize: 13, fontWeight: '700' },

  sectionLabel: {
    color: '#8b949e',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  log: {
    flex: 1,
    backgroundColor: '#161b22',
    borderRadius: 8,
    padding: 12,
    marginBottom: 18,
  },
  logLine: {
    color: '#e6edf3',
    fontSize: 13,
    fontFamily: 'monospace',
    marginBottom: 10,
  },
  disconnect: {
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  disconnectText: { color: '#8b949e', fontSize: 14 },
});

import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Animated } from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';

// In-app splash: shown for ~1.4s on launch, then fades into the main UI.
export default function SplashScreen({ onDone }) {
  // Start fully visible so the very first frame hides the app UI behind it.
  const fade = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    // Gentle pop-in on the logo (opacity stays at 1 the whole time).
    Animated.spring(scale, { toValue: 1, useNativeDriver: true }).start();

    const t = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: true }).start(onDone);
    }, 1400);
    return () => clearTimeout(t);
  }, []);

  return (
    <Animated.View style={[styles.container, { opacity: fade, transform: [{ scale }] }]}>
      <View style={styles.logoWrap}>
        <Svg width={120} height={120} viewBox="0 0 100 100">
          {/* Paper card */}
          <Rect x="14" y="14" width="72" height="72" rx="6" fill="#161b22" stroke="#00f0ff" strokeWidth="1.5" />
          {/* Squiggly plotted line */}
          <Path
            d="M22 68 Q 34 40, 50 55 T 78 32"
            stroke="#00f0ff"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
          {/* Pen dot */}
          <Circle cx="78" cy="32" r="4" fill="#00e676" />
        </Svg>
      </View>
      <Text style={styles.title}>CNC Sketcher</Text>
      <Text style={styles.sub}>Draw · Import · Plot</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0d1117',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoWrap: {
    marginBottom: 24,
  },
  title: {
    color: '#e6edf3',
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  sub: {
    color: '#8b949e',
    fontSize: 14,
    marginTop: 4,
    letterSpacing: 4,
    textTransform: 'uppercase',
  },
});

import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PlotterProvider } from './src/context/PlotterContext';
import ConnectScreen from './src/screens/ConnectScreen';
import JogScreen from './src/screens/JogScreen';
import DrawScreen from './src/screens/DrawScreen';
import PresetsScreen from './src/screens/PresetsScreen';
import ImportScreen from './src/screens/ImportScreen';
import SplashScreen from './src/screens/SplashScreen';

const Tab = createBottomTabNavigator();

const darkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: '#00f0ff',
    background: '#0d1117',
    card: '#0d1117',
    text: '#e6edf3',
    border: '#30363d',
    notification: '#00f0ff',
  },
};

const TAB_ICONS = {
  Connect: 'bluetooth-outline',
  Draw: 'brush-outline',
  Presets: 'shapes-outline',
  Import: 'image-outline',
  Jog: 'game-controller-outline',
};

function TabNav() {
  // Bottom inset is the height of Android's gesture-bar or 3-button nav.
  // Adding it to the tab bar pushes the tab bar above the system UI so
  // taps don't fight with the phone's own buttons.
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: '#00f0ff',
        tabBarInactiveTintColor: '#6b7280',
        tabBarStyle: {
          backgroundColor: '#161b22',
          borderTopColor: '#21262d',
          height: 60 + bottomInset,
          paddingTop: 6,
          paddingBottom: bottomInset,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.3,
        },
        tabBarIcon: ({ color, focused }) => (
          <Ionicons
            name={TAB_ICONS[route.name]}
            size={focused ? 24 : 22}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen name="Connect" component={ConnectScreen} />
      <Tab.Screen name="Draw" component={DrawScreen} />
      <Tab.Screen name="Import" component={ImportScreen} />
      <Tab.Screen name="Presets" component={PresetsScreen} />
      <Tab.Screen name="Jog" component={JogScreen} />
    </Tab.Navigator>
  );
}

export default function App() {
  const [splashDone, setSplashDone] = useState(false);

  return (
    <SafeAreaProvider>
      <PlotterProvider>
        <NavigationContainer theme={darkTheme}>
          <TabNav />
        </NavigationContainer>
        {!splashDone && <SplashScreen onDone={() => setSplashDone(true)} />}
        <StatusBar style="light" />
      </PlotterProvider>
    </SafeAreaProvider>
  );
}

// PlotterContext - shared state for the whole app.
// Any screen can read the connection status, current pen position,
// or send commands, without prop-drilling.

import { createContext, useContext, useRef, useState, useEffect } from 'react';
import { Alert } from 'react-native';
import { MockTransport } from '../transport/MockTransport';
import { CommandQueue } from '../commands/CommandQueue';

const PlotterContext = createContext(null);

export function PlotterProvider({ children }) {
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState('Disconnected');
  const [logs, setLogs] = useState([]);
  const [progress, setProgress] = useState(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [penDown, setPenDown] = useState(false);

  const transportRef = useRef(null);
  const queueRef = useRef(null);

  useEffect(() => {
    transportRef.current = new MockTransport();
    queueRef.current = new CommandQueue(transportRef.current);
    queueRef.current.onProgress = (p) => setProgress(p);
    queueRef.current.onDone = ({ sent }) => {
      setProgress(null);
      // Only announce non-trivial plots — single-button taps (Beep, Home)
      // don't need a popup.
      if (sent >= 3) {
        Alert.alert('Plot complete', `${sent} commands sent.`);
      }
    };

    // Mirror send/reply into the visible log
    const origReply = transportRef.current.onReply;
    transportRef.current.onReply = (reply) => {
      appendLog('< ' + reply);
      if (origReply) origReply(reply);
    };
    const origSend = transportRef.current.send.bind(transportRef.current);
    transportRef.current.send = async (cmd) => {
      appendLog('> ' + cmd);
      return origSend(cmd);
    };
  }, []);

  function appendLog(msg) {
    setLogs(prev => [...prev.slice(-49), msg]);
  }

  async function connect() {
    setStatus('Connecting...');
    await transportRef.current.connect();
    setConnected(true);
    setStatus('Connected to ' + transportRef.current.deviceName);
    setPosition({ x: 0, y: 0 });
    setPenDown(false);
  }

  async function disconnect() {
    await transportRef.current.disconnect();
    setConnected(false);
    setStatus('Disconnected');
    setLogs([]);
  }

  function sendCommand(cmd) {
    if (!connected) return;
    queueRef.current.enqueue(cmd);
  }

  function moveTo(x, y) {
    if (!connected) return;
    setPosition({ x, y });
    queueRef.current.enqueue(`M ${x} ${y}`);
  }

  function setPen(down) {
    if (!connected) return;
    setPenDown(down);
    queueRef.current.enqueue(`P ${down ? 1 : 0}`);
  }

  function home() {
    if (!connected) return;
    setPosition({ x: 0, y: 0 });
    queueRef.current.enqueue('H');
  }

  function cancelPlot() {
    if (queueRef.current) queueRef.current.clear();
    setProgress(null);
  }

  return (
    <PlotterContext.Provider value={{
      connected, status, logs, progress, position, penDown,
      connect, disconnect, sendCommand, moveTo, setPen, home, cancelPlot,
    }}>
      {children}
    </PlotterContext.Provider>
  );
}

export function usePlotter() {
  const ctx = useContext(PlotterContext);
  if (!ctx) throw new Error('usePlotter must be inside PlotterProvider');
  return ctx;
}

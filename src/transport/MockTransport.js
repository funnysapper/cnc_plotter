// MockTransport - fake plotter for development without hardware.
// Behaves like a real plotter: accepts commands, replies with "OK" after a
// small delay. When we swap this for the real Bluetooth transport later,
// the rest of the app won't need to change.

export class MockTransport {
  constructor() {
    this.connected = false;
    this.log = [];
    this.onReply = null;
    this.deviceName = 'Fake Plotter';
  }

  async connect() {
    await sleep(500);
    this.connected = true;
    this._log('CONNECTED to ' + this.deviceName);
    setTimeout(() => this._deliver('READY'), 100);
    return true;
  }

  async disconnect() {
    this.connected = false;
    this._log('DISCONNECTED');
  }

  async send(command) {
    if (!this.connected) throw new Error('Not connected');
    this._log('> ' + command);
    // Fast fake timing so demos don't take an hour. Real hardware will
    // impose its own timing when we swap this out for the Bluetooth
    // transport later.
    const delay = command.startsWith('M') ? 2 : 10;
    setTimeout(() => this._deliver('OK'), delay);
  }

  _deliver(reply) {
    this._log('< ' + reply);
    if (this.onReply) this.onReply(reply);
  }

  _log(msg) {
    this.log.push({ time: Date.now(), msg });
    console.log('[MockTransport]', msg);
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

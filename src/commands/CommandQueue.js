// CommandQueue - sends commands to the plotter one at a time, waiting
// for the plotter's "OK" reply between each. This is the flow control
// that keeps the Arduino's small input buffer from overflowing.

export class CommandQueue {
  constructor(transport) {
    this.transport = transport;
    this.queue = [];
    this.running = false;
    this.paused = false;
    this.sent = 0;
    this.total = 0;
    this.onProgress = null;
    this.onDone = null;
    this.onError = null;

    // Route the transport's replies through us
    this.transport.onReply = (reply) => this._handleReply(reply);
    this._pendingResolve = null;
  }

  // Add commands and start (or continue) sending
  enqueue(commands) {
    if (!Array.isArray(commands)) commands = [commands];
    this.queue.push(...commands);
    this.total = this.sent + this.queue.length;
    if (!this.running) this._run();
  }

  pause() { this.paused = true; }
  resume() {
    this.paused = false;
    if (!this.running) this._run();
  }

  clear() {
    this.queue = [];
    this.sent = 0;
    this.total = 0;
  }

  async _run() {
    this.running = true;
    try {
      while (this.queue.length > 0 && !this.paused) {
        const cmd = this.queue.shift();
        await this.transport.send(cmd);
        await this._waitForReply();
        this.sent++;
        if (this.onProgress) {
          this.onProgress({ sent: this.sent, total: this.total });
        }
      }
      if (this.queue.length === 0 && this.onDone) {
        this.onDone({ sent: this.sent });
      }
    } catch (err) {
      if (this.onError) this.onError(err);
    } finally {
      this.running = false;
    }
  }

  _waitForReply() {
    return new Promise(resolve => {
      this._pendingResolve = resolve;
    });
  }

  _handleReply(reply) {
    // READY is a startup signal, not an ack for a queued command
    if (reply === 'READY') return;
    if (this._pendingResolve) {
      const resolve = this._pendingResolve;
      this._pendingResolve = null;
      resolve(reply);
    }
  }
}

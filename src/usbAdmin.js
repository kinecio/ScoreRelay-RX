/**
 * Requests to the device over the USB link: the same questions and settings the
 * Bluetooth link carries, on the USB link's ADMIN channel.
 *
 * A message that fits one frame is sent as plain JSON. A longer answer arrives in
 * pieces, each starting with [total length: 2 bytes, high first][piece number: 1 byte].
 * The device handles one request at a time, so requests are queued.
 */

'use strict';

const TIMEOUT_MS = 20000;
const MAX_REQUEST = 2048; // one frame; nothing sent from here comes close

class UsbAdminError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'UsbAdminError';
    this.code = code;
  }
}

class UsbAdmin {
  /** @param {(payload: Buffer) => void} send writes one ADMIN frame */
  constructor(send, timeoutMs = TIMEOUT_MS) {
    this.send = send;
    this.timeoutMs = timeoutMs;
    this.nextId = 1;
    this.waiter = null;
    this.queue = Promise.resolve();
    this.resetPieces();
  }

  resetPieces() {
    this.pieces = [];
    this.total = 0;
    this.got = 0;
    this.nextSeq = 0;
  }

  /** The link went away: fail whatever is waiting. */
  reset(message = 'The connection was closed') {
    this.resetPieces();
    this.settle((w) => w.reject(new UsbAdminError('disconnected', message)));
  }

  settle(fn) {
    if (!this.waiter) return;
    const w = this.waiter;
    this.waiter = null;
    clearTimeout(w.timer);
    fn(w);
  }

  /** Feed one ADMIN frame from the device. */
  handleFrame(payload) {
    if (!payload || !payload.length) return;
    if (this.total === 0 && payload[0] === 0x7b) {
      this.dispatch(payload.toString('utf8'));
      return;
    }
    if (payload.length < 3) return;
    const total = payload.readUInt16BE(0);
    const seq = payload[2];
    if (this.total === 0) {
      if (total === 0 || seq !== 0) return; // must start at the beginning
      this.total = total;
    } else if (seq !== this.nextSeq) {
      this.resetPieces();
      this.settle((w) => w.reject(new UsbAdminError('truncated', "Part of the device's answer was lost. Try again.")));
      return;
    }
    const piece = payload.subarray(3);
    this.pieces.push(piece);
    this.got += piece.length;
    this.nextSeq = (seq + 1) & 0xff;
    if (this.got >= this.total) {
      const text = Buffer.concat(this.pieces).subarray(0, this.total).toString('utf8');
      this.resetPieces();
      this.dispatch(text);
    }
  }

  dispatch(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch (_) {
      return;
    }
    if (this.waiter && msg && msg.id === this.waiter.id) this.settle((w) => w.resolve(msg));
  }

  /** Queue one request and resolve with its result. */
  rpc(method, params, timeoutMs) {
    const run = () => this.rpcNow(method, params, timeoutMs);
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  async rpcNow(method, params, timeoutMs) {
    const reply = await new Promise((resolve, reject) => {
      const id = this.nextId++;
      const bytes = Buffer.from(JSON.stringify({ id, method, params: params || {} }), 'utf8');
      if (bytes.length > MAX_REQUEST) {
        reject(new UsbAdminError('request_too_large', 'The request is too large'));
        return;
      }
      const timer = setTimeout(() => {
        this.resetPieces();
        this.settle((w) => w.reject(new UsbAdminError('timeout', 'The device did not answer. Check the cable and the port, then try again.')));
      }, timeoutMs || this.timeoutMs);
      // Registered before the write so a fast answer cannot slip past us.
      this.waiter = { id, resolve, reject, timer };
      this.send(bytes);
    });
    if (reply.ok) return reply.result || {};
    const e = reply.error || {};
    throw new UsbAdminError(e.code || 'device_error', e.message || "The device rejected '" + method + "'");
  }
}

module.exports = { UsbAdmin, UsbAdminError };

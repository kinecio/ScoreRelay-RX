/**
 * USB link ("USB device" mode) — server-side.
 *
 * A ScoreRelay device with no network still streams its live state over its
 * native USB port, and can carry its cloud connection over that same port
 * (usbTunnel.js). This module owns the serial port from the Node process, so
 * the connection stays up whether or not a browser window is open — that is
 * the whole reason it lives here rather than using the browser's Web Serial.
 *
 * Flow: open the port → send `{"t":"hello"}` → the device replies with its
 * firmware/sport, and, when its cloud relay is on, where the host should
 * connect. Then ping every few seconds (the device
 * stops streaming if it hasn't heard from a host) and deframe STATE / CTRL /
 * PIPE messages as they arrive.
 *
 * A wireless receiver (a small unit that carries a ScoreRelay device's link by radio)
 * plugs into the same port and looks like a device: everything above applies, and it
 * also reports its own status and accepts pairing settings (see `receiver` below).
 *
 * The serial transport is injectable (see `setTransportFactory`) so the
 * framing/handshake logic is testable without a device.
 */

'use strict';

const { UsbFrameParser, buildCtrlFrame, buildFrame, splitPayload, CH_STATE, CH_CTRL, CH_PIPE, CH_ADMIN } = require('./usbFrame');
const { feedEnvelope } = require('./scoreboardData');
const usbTunnel = require('./usbTunnel');
const networkOutputs = require('./networkOutputs');
const { UsbAdmin } = require('./usbAdmin');

const PING_INTERVAL_MS = 5000;
const RECONNECT_DELAY_MS = 3000;
// After a restart asked for here the port can stay open, but the device has
// forgotten this computer: say hello again until it answers.
const RESTART_WAIT_MS = 3000;
const REHELLO_MS = 2000;
const REHELLO_TRIES = 30;

let transportFactory = null; // lazily defaults to the real `serialport`
let port = null;
let portPath = '';
let parser = null;
let pingTimer = null;
let reconnectTimer = null;
let opened = false;
let lastFrameAt = 0;
let messageCount = 0;
let lastActivity = null;
let lastError = null;
let deviceInfo = { fw: null, sport: null };
// Present only when the attached unit is a wireless receiver (it sends rx_status).
let receiver = null;
let receiverSeenAt = 0;
const RECEIVER_STALE_MS = 8000;
let pendingReceiverReply = null; // { resolve, reject, timer }
let rehelloTimer = null;
let restartWaitMs = RESTART_WAIT_MS;
const admin = new UsbAdmin((bytes) => writeFrame(CH_ADMIN, bytes));

function defaultTransport() {
  // Lazy so the module loads (and tests run) without the native dependency.
  const { SerialPort } = require('serialport');
  return SerialPort;
}

function setTransportFactory(factory) {
  transportFactory = factory;
}

function transport() {
  return transportFactory ? transportFactory() : defaultTransport();
}

async function listPorts() {
  const SerialPort = transport();
  const ports = await SerialPort.list();
  return (ports || []).map((p) => ({
    path: p.path,
    label: p.friendlyName || p.manufacturer || p.path,
    manufacturer: p.manufacturer || '',
    serialNumber: p.serialNumber || '',
    vendorId: p.vendorId || '',
    productId: p.productId || '',
    // Espressif's built-in USB serial port: what the wireless receiver shows up as (and a
    // ScoreRelay Pro whose cable is in the wrong one of its two USB-C ports, #1).
    likelyReceiver: String(p.vendorId || '').toLowerCase() === '303a',
    // The USB serial chip on a ScoreRelay Pro's USB-C port #2, the one for a computer.
    likelyPro: String(p.vendorId || '').toLowerCase() === '1a86' && String(p.productId || '').toLowerCase() === '7523',
  }));
}

function clearTimers() {
  if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  stopRehello();
}

function stopRehello() {
  if (rehelloTimer) { clearTimeout(rehelloTimer); rehelloTimer = null; }
}

function rehello(tries = REHELLO_TRIES, delay = restartWaitMs) {
  stopRehello();
  if (tries <= 0) return;
  rehelloTimer = setTimeout(() => {
    sendCtrl({ t: 'hello' });
    rehello(tries - 1, REHELLO_MS);
  }, delay);
}

function scheduleReconnect() {
  if (!opened || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (opened) connect();
  }, RECONNECT_DELAY_MS);
}

function sendCtrl(obj) {
  if (!port || !port.isOpen) return;
  try {
    port.write(buildCtrlFrame(obj));
  } catch (err) {
    lastError = err;
  }
}

function writeFrame(channel, bytes) {
  if (!port || !port.isOpen) return;
  try {
    // The cloud connection hands over more than one frame can carry per read; send it as consecutive frames.
    if (channel === CH_PIPE) {
      for (const part of splitPayload(bytes)) port.write(buildFrame(channel, part));
      return;
    }
    port.write(buildFrame(channel, bytes));
  } catch (err) {
    lastError = err;
  }
}

function handleCtrl(payload) {
  let obj;
  try {
    obj = JSON.parse(payload.toString('utf8'));
  } catch (_) {
    return;
  }
  if (!obj || typeof obj.t !== 'string') return;

  if (obj.t === 'rx_status') {
    receiver = obj;
    receiverSeenAt = Date.now();
    return;
  }
  if (obj.t === 'rx_set' || obj.t === 'rx_reboot' || obj.t === 'rx_error') {
    receiverSeenAt = Date.now();
    if (pendingReceiverReply) {
      const { resolve, timer } = pendingReceiverReply;
      pendingReceiverReply = null;
      clearTimeout(timer);
      resolve(obj);
    }
    return;
  }

  if (obj.t !== 'hello') return;
  stopRehello();
  // A hello means the device has just (re)attached this computer and started its cloud
  // connection from scratch. Drop any socket left over from the previous session so the
  // device's fresh handshake gets a fresh connection to the cloud instead of being fed
  // into a stale one.
  usbTunnel.stop();
  deviceInfo = { fw: obj.fw || null, sport: obj.sport || null };
  if (obj.tunnel && typeof obj.tunnel.host === 'string' && Number.isInteger(obj.tunnel.port) && obj.tunnel.port > 0) {
    usbTunnel.configure({ host: obj.tunnel.host, port: obj.tunnel.port });
  } else {
    // Device isn't tunnelling — drop any stale destination/socket.
    usbTunnel.reset();
  }
}

function onData(chunk) {
  lastFrameAt = Date.now();
  for (const frame of parser.feed(chunk)) {
    if (frame.channel === CH_STATE) {
      try {
        const envelope = JSON.parse(frame.payload.toString('utf8'));
        messageCount++;
        lastActivity = new Date();
        feedEnvelope(envelope, { onError: (err) => { lastError = err; } });
      } catch (_) {
        // ignore a malformed state payload
      }
    } else if (frame.channel === CH_CTRL) {
      handleCtrl(frame.payload);
    } else if (frame.channel === CH_PIPE) {
      usbTunnel.sendToCloud(frame.payload);
    } else if (frame.channel === CH_ADMIN) {
      admin.handleFrame(frame.payload);
    }
  }
}

function connect() {
  let SerialPort;
  try {
    SerialPort = transport();
  } catch (err) {
    lastError = err;
    scheduleReconnect();
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    let resolved = false;
    const done = (ok) => {
      if (!resolved) {
        resolved = true;
        resolve(ok);
      }
    };

    port = new SerialPort({ path: portPath, baudRate: 115200, autoOpen: false });
    parser = new UsbFrameParser();
    port.on('data', onData);
    port.on('error', (err) => {
      lastError = err;
      scheduleReconnect();
      done(false);
    });
    port.on('close', () => {
      admin.reset('The device was unplugged or restarted');
      if (opened) scheduleReconnect();
    });
    port.open((err) => {
      if (err) {
        lastError = err;
        scheduleReconnect();
        done(false);
        return;
      }
      lastError = null;
      lastFrameAt = Date.now();
      sendCtrl({ t: 'hello' });
      pingTimer = setInterval(() => sendCtrl({ t: 'ping' }), PING_INTERVAL_MS);
      done(true);
    });
  });
}

/** Open (or re-open) the device's USB port. Idempotent for the same path. */
function open(path) {
  if (opened && portPath === path && port && port.isOpen) {
    return Promise.resolve(true);
  }
  close();
  opened = true;
  portPath = path;
  return connect();
}

function close() {
  opened = false;
  clearTimers();
  usbTunnel.reset();
  receiver = null;
  receiverSeenAt = 0;
  admin.reset();
  if (pendingReceiverReply) {
    clearTimeout(pendingReceiverReply.timer);
    pendingReceiverReply.reject(new Error('The connection was closed'));
    pendingReceiverReply = null;
  }
  if (port) {
    const closing = port;
    port = null;
    try {
      if (closing.isOpen) closing.close(() => {});
    } catch (_) {}
  }
  portPath = '';
}

function isConnected() {
  return !!(opened && port && port.isOpen);
}

/** The attached wireless receiver's last report, or null when the unit is not one
 *  (or has gone quiet). Wording here stays user-level: this is shown in the page. */
function getReceiver() {
  if (!receiver || Date.now() - receiverSeenAt > RECEIVER_STALE_MS) return null;
  return {
    address: receiver.mac || '',
    paired: receiver.configured === true,
    radioReady: receiver.radio_ok !== false,
    channel: Number.isInteger(receiver.channel) ? receiver.channel : null,
    linked: receiver.link === true,
    deviceAddress: receiver.sender || '',
    signal: typeof receiver.rssi === 'number' ? receiver.rssi : null,
    lastHeardMs: typeof receiver.age_ms === 'number' && receiver.age_ms >= 0 ? receiver.age_ms : null,
    firmware: receiver.fw || null,
    resends: receiver.retransmits || 0,
    restarts: receiver.resets || 0,
    dropped: receiver.dropped || 0,
  };
}

/** Pair the attached receiver. `key` is 32 hex digits, or `generateKey` makes a new one
 *  (returned once). The receiver restarts to apply it. Rejects when no receiver answers. */
function receiverSet({ key, generateKey, channel } = {}) {
  if (!isConnected()) return Promise.reject(new Error('Open the receiver\'s USB port first'));
  if (!getReceiver()) return Promise.reject(new Error('The connected unit is not a wireless receiver'));
  const msg = { t: 'rx_set' };
  if (generateKey) msg.generate_key = true;
  else if (typeof key === 'string' && key) msg.key = key.trim();
  if (channel !== undefined && channel !== null && channel !== '') msg.channel = Number(channel);
  if (!msg.generate_key && !msg.key && msg.channel === undefined) {
    return Promise.reject(new Error('Give a key, ask for a new key, or choose a channel'));
  }
  if (pendingReceiverReply) return Promise.reject(new Error('Another receiver request is still in progress'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingReceiverReply = null;
      reject(new Error('The receiver did not answer'));
    }, 5000);
    pendingReceiverReply = { resolve, reject, timer };
    sendCtrl(msg);
  }).then((reply) => {
    if (reply.ok === false) throw new Error(reply.error || 'The receiver refused the settings');
    return { key: reply.key || null, restarts: reply.applies === 'restart' };
  });
}

/** Sign in to the device, then run `work(rpc)`. The password is used once and not kept. */
async function withDevice(password, work) {
  if (!isConnected()) throw new Error("Connect to the device's USB port first");
  if (typeof password !== 'string' || !password) throw new Error("Enter the device's admin password");
  const rpc = (method, params, timeoutMs) => admin.rpc(method, params, timeoutMs);
  const r = await rpc('login', { password });
  if (r.must_change_password) {
    throw new Error('This device is still using its default password. Connect over Bluetooth and set a new one first.');
  }
  return work(rpc);
}

/** The Ethernet bridge and cloud tunnel settings (see networkOutputs.js). */
function readNetworkOutputs(password) {
  return withDevice(password, (rpc) => networkOutputs.read(rpc));
}

function setEthernetBridge(password, bridge) {
  return withDevice(password, (rpc) => networkOutputs.saveBridge(rpc, bridge));
}

/** Turn the cloud tunnel on or off and restart the device, which is what applies it. */
function setCloudTunnel(password, enabled) {
  return withDevice(password, async (rpc) => {
    await networkOutputs.saveTunnel(rpc, enabled);
    try {
      await rpc('reboot', {}, 4000);
    } catch (err) {
      // The device restarts right after answering, so the answer can vanish.
      if (err.code !== 'timeout' && err.code !== 'disconnected') throw err;
    }
    usbTunnel.reset();
    if (opened) rehello();
  });
}

/** Override how long to wait after a restart (tests). */
function setTimings(t) {
  if (t && t.restartWaitMs > 0) restartWaitMs = t.restartWaitMs;
}

function getStats() {
  return {
    receiver: getReceiver(),
    active: opened,
    connected: isConnected(),
    portLabel: portPath || '',
    messageCount,
    lastActivity: lastActivity ? lastActivity.toISOString() : null,
    lastError: lastError ? lastError.message || String(lastError) : null,
    firmware: deviceInfo.fw,
    sport: deviceInfo.sport,
    tunnel: usbTunnel.status(),
  };
}

// Route whatever the relay receives from the cloud back onto the USB link.
usbTunnel.setOnData((data) => writeFrame(CH_PIPE, data));

module.exports = {
  setTransportFactory,
  listPorts,
  open,
  close,
  isConnected,
  getStats,
  getReceiver,
  receiverSet,
  readNetworkOutputs,
  setEthernetBridge,
  setCloudTunnel,
  setTimings,
};

/**
 * Ethernet bridge output and cloud tunnel: reading and changing these two
 * settings on a connected device. Works over any link that can send the device
 * a request, so Bluetooth and USB share it; `rpc(method, params)` resolves with
 * the device's answer.
 *
 * The device's `setSettings` is not a partial update: a flag that is left out is
 * saved as off. So changing only the Ethernet bridge means reading the settings
 * first and sending the rest back unchanged. The controller is left out on
 * purpose (sending it makes the device switch controllers again).
 */

'use strict';

const DEFAULT_BRIDGE_PORT = 1011;
const FLAGS = ['http_endpoint_enabled', 'mqtt_config_enabled', 'tcp_feed_enabled', 'test_cloud_data_enabled'];
const KEEP = [
  'scorerelay_wireless_channel',
  'wireless_group',
  'wireless_channel',
  'wireless_system_id',
  'xbee_channel',
  'xbee_pan_id',
  'wireless_output_enabled',
  'wireless_output_network_id',
  'wireless_output_channel',
];

function hasBridge(s) {
  return !!s && typeof s.ethernet_bridge_output_enabled === 'boolean';
}

function hasTunnel(s) {
  return !!s && typeof s.usb_tunnel_enabled === 'boolean';
}

/** What is wrong with the typed values, in words; '' when they are fine. */
function bridgeError(enabled, host, port) {
  if (enabled && !host) return 'Enter the bridge peer host: the IP address or .local name of the receiving ScoreRelay.';
  if (host && !/^[A-Za-z0-9._-]{1,63}$/.test(host)) {
    return 'The bridge peer host can only use letters, numbers, dots, dashes and underscores (63 characters at most).';
  }
  if (!(Number.isInteger(port) && port >= 1 && port <= 65535)) return 'The bridge port must be a whole number from 1 to 65535.';
  return '';
}

/** The request that changes only the Ethernet bridge, built from the device's current settings. */
function bridgeParams(s, enabled, host, port) {
  if (!hasBridge(s)) throw new Error('This device does not have an Ethernet bridge output.');
  const p = {};
  for (const k of FLAGS) {
    if (typeof s[k] !== 'boolean') throw new Error('The device did not report all its settings, so nothing was changed.');
    p[k] = s[k];
  }
  for (const k of KEEP) if (s[k] !== undefined && s[k] !== null) p[k] = s[k];
  if (typeof s.wireless_auto_scan === 'boolean') p.wireless_auto_scan = s.wireless_auto_scan ? 1 : 0; // the device reads this one as a number
  p.ethernet_bridge_output_enabled = enabled;
  p.ethernet_bridge_peer_host = host;
  p.ethernet_bridge_port = port;
  return p;
}

/** What the page shows. `bridge` / `tunnel` are null on a device without that setting. */
async function read(rpc) {
  const s = await rpc('getSettings');
  let bridgeMode = false;
  if (hasTunnel(s)) {
    try {
      const r = await rpc('getEspNow');
      bridgeMode = !!(r && r.espnow && r.espnow.configured_role === 'tx');
    } catch (_) {
      // A device without ScoreRelay Bridge.
    }
  }
  return {
    bridge: hasBridge(s)
      ? {
          enabled: s.ethernet_bridge_output_enabled,
          host: s.ethernet_bridge_peer_host || '',
          port: s.ethernet_bridge_port || DEFAULT_BRIDGE_PORT,
        }
      : null,
    // ScoreRelay Bridge runs through the tunnel, so it must stay on in that mode.
    tunnel: hasTunnel(s) ? { enabled: s.usb_tunnel_enabled, required: bridgeMode } : null,
  };
}

/** Save the Ethernet bridge and check that the device kept it. Resolves with what `read` returns. */
async function saveBridge(rpc, { enabled, host, port } = {}) {
  const on = enabled === true;
  const h = String(host || '').trim();
  const p = Number(port);
  const bad = bridgeError(on, h, p);
  if (bad) throw new Error(bad);
  await rpc('setSettings', bridgeParams(await rpc('getSettings'), on, h, p));
  const now = await read(rpc);
  if (!now.bridge || now.bridge.enabled !== on || now.bridge.host !== h || now.bridge.port !== p) {
    // Some older firmware answers "success" but does not store it.
    throw new Error('The device did not keep the change. Update its firmware, then try again.');
  }
  return now;
}

/** Turn the cloud tunnel on or off. It applies when the device restarts, which the caller does. */
async function saveTunnel(rpc, enabled) {
  if (!enabled) {
    // A device too old to list its settings has no Bridge mode to protect.
    const now = await read(rpc).catch(() => null);
    if (now && now.tunnel && now.tunnel.required) {
      throw new Error('ScoreRelay Bridge uses the cloud tunnel, so it stays on while the device is in Bridge mode.');
    }
  }
  await rpc('setTunnel', { enabled: !!enabled });
}

module.exports = { bridgeError, bridgeParams, read, saveBridge, saveTunnel };

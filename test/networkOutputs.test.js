'use strict';

// Ethernet bridge and cloud tunnel settings (src/networkOutputs.js). The fake
// device behaves like a real one: anything left out of `setSettings` becomes off.

const test = require('node:test');
const assert = require('node:assert');
const net = require('../src/networkOutputs');

const FLAGS = ['http_endpoint_enabled', 'mqtt_config_enabled', 'tcp_feed_enabled', 'test_cloud_data_enabled', 'wireless_output_enabled'];

function device(over = {}, opts = {}) {
  const d = {
    sent: [],
    settings: {
      http_endpoint_enabled: true, mqtt_config_enabled: true, tcp_feed_enabled: false, test_cloud_data_enabled: false,
      manufacturer: 'daktronics', model: '5000', sport: 'basketball', input_type: 'cl',
      wireless_auto_scan: false, wireless_group: 3, wireless_channel: 12, wireless_system_id: null,
      wireless_output_enabled: true, wireless_output_network_id: 4, wireless_output_channel: 2,
      ethernet_bridge_output_enabled: false, ethernet_bridge_peer_host: '', ethernet_bridge_port: 1011,
      usb_tunnel_enabled: false, usb_tunnel_port: 18883, mqtt_transport: 'auto', ...over,
    },
  };
  d.rpc = async (method, params) => {
    d.sent.push([method, params]);
    if (method === 'getSettings') return { ...d.settings };
    if (method === 'setSettings') {
      FLAGS.forEach((k) => { d.settings[k] = params[k] === true; });
      if (!opts.forgets) Object.assign(d.settings, Object.fromEntries(Object.entries(params).filter(([k]) => k.startsWith('ethernet_'))));
      return {};
    }
    if (method === 'getEspNow') return { espnow: { configured_role: opts.role || 'off' } };
    if (method === 'setTunnel') { d.settings.usb_tunnel_enabled = params.enabled; return {}; }
    throw new Error('unexpected ' + method);
  };
  return d;
}

test('reads both settings, and reports a device that has neither', async () => {
  const d = device({ usb_tunnel_enabled: true }, { role: 'tx' });
  assert.deepStrictEqual(await net.read(d.rpc), {
    bridge: { enabled: false, host: '', port: 1011 },
    tunnel: { enabled: true, required: true },
  });
  assert.deepStrictEqual(await net.read(async () => ({})), { bridge: null, tunnel: null });
});

test('saving the bridge leaves every other setting as it was', async () => {
  const d = device();
  const before = { ...d.settings };
  await net.saveBridge(d.rpc, { enabled: true, host: ' scorerelay0042.local ', port: '1200' });
  assert.deepStrictEqual(d.settings, {
    ...before, ethernet_bridge_output_enabled: true, ethernet_bridge_peer_host: 'scorerelay0042.local', ethernet_bridge_port: 1200,
  });
  const params = d.sent.find(([m]) => m === 'setSettings')[1];
  assert.strictEqual(params.wireless_auto_scan, 0);
  for (const k of ['manufacturer', 'model', 'sport', 'input_type', 'usb_tunnel_enabled', 'mqtt_transport']) assert.ok(!(k in params), k);
});

test('refuses bad values and incomplete settings before changing anything', async () => {
  for (const bad of [{ enabled: true, host: '', port: 1011 }, { enabled: true, host: 'a b', port: 1011 }, { enabled: true, host: 'a', port: 0 }]) {
    const d = device();
    await assert.rejects(() => net.saveBridge(d.rpc, bad));
    assert.deepStrictEqual(d.sent, []);
  }
  const d = device({ tcp_feed_enabled: undefined });
  await assert.rejects(() => net.saveBridge(d.rpc, { enabled: true, host: 'a', port: 1 }), /nothing was changed/);
  assert.ok(!d.sent.some(([m]) => m === 'setSettings'));
});

test('says so when the device did not keep the change', async () => {
  await assert.rejects(() => net.saveBridge(device({}, { forgets: true }).rpc, { enabled: true, host: 'a', port: 1 }), /did not keep/);
});

test('the tunnel cannot be turned off in Bridge mode', async () => {
  const d = device({ usb_tunnel_enabled: true }, { role: 'tx' });
  await assert.rejects(() => net.saveTunnel(d.rpc, false), /Bridge mode/);
  const e = device({ usb_tunnel_enabled: true });
  await net.saveTunnel(e.rpc, false);
  assert.strictEqual(e.settings.usb_tunnel_enabled, false);
});

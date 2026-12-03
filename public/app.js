(function () {
  const API = '/api';

  const $ = (id) => document.getElementById(id);
  const modeRadios = document.querySelectorAll('input[name="mode"]');
  const cloudFields = $('cloud-fields');
  const localFields = $('local-fields');
  const cloudToken = $('cloud-token');
  const saveCredentials = $('save-credentials');
  const localHost = $('local-host');
  const localPort = $('local-port');
  const localToken = $('local-token');
  const usbFields = $('usb-fields');
  const usbPortName = $('usb-port-name');
  const usbPortSelect = $('usb-port-select');
  const btnRefreshUsb = $('btn-refresh-usb');
  const bleFields = $('ble-fields');
  const bleDeviceSelect = $('ble-device-select');
  const btnScanBle = $('btn-scan-ble');
  const bleScanStatus = $('ble-scan-status');
  const blePassword = $('ble-password');
  const bleStatus = $('ble-status');
  const bleManage = $('ble-manage');
  let linkLoaded = false;
  let blePro = false;   // a ScoreRelay Pro: scoreboard ports lettered A-D on its lid
  const outputJson = $('output-json');
  const outputTxt = $('output-txt');
  const outputTcp = $('output-tcp');
  const outputGraphic = $('output-graphic');
  const btnConnect = $('btn-connect');
  const btnDisconnect = $('btn-disconnect');
  const connectionStatus = $('connection-status');
  const statsLine = $('stats-line');
  const errorLine = $('error-line');
  const dataPreview = $('data-preview');
  const btnRawData = $('btn-raw-data');
  const updateBanner = $('update-banner');
  const updateLink = $('update-link');
  const dismissUpdate = $('dismiss-update');
  const checkUpdates = $('check-updates');
  const versionEl = $('version');
  const dataPathInput = $('data-path');
  const btnSavePath = $('btn-save-path');

  function getMode() {
    return document.querySelector('input[name="mode"]:checked')?.value || 'cloud';
  }

  function toggleModeFields() {
    const mode = getMode();
    cloudFields.classList.toggle('hidden', mode !== 'cloud');
    localFields.classList.toggle('hidden', mode !== 'local');
    usbFields.classList.toggle('hidden', mode !== 'usb');
    bleFields.classList.toggle('hidden', mode !== 'ble');
    if (mode === 'usb' && usbPortSelect && !usbPortSelect.options.length) loadUsbPorts();
  }

  modeRadios.forEach((r) => r.addEventListener('change', toggleModeFields));
  toggleModeFields();

  function loadCredentials() {
    fetch(API + '/credentials')
      .then((res) => res.json())
      .then((data) => {
        if (data.token) cloudToken.value = data.token;
      })
      .catch(() => {});
  }

  function refreshStats() {
    fetch(API + '/stats')
      .then((res) => res.json())
      .then((data) => {
        const connected = data.connected === true;
        connectionStatus.textContent = connected ? 'Connected (' + (data.mode || '') + ')' : 'Disconnected';
        connectionStatus.className = 'status ' + (connected ? 'connected' : 'disconnected');
        statsLine.textContent = 'Messages: ' + (data.messageCount || 0) + '. Last activity: ' + (data.lastActivity || '—');
        if (data.mode === 'usb' && data.usbPort) {
          usbPortName.textContent = 'Connected to ' + data.usbPort + '.' +
            (data.usbTunnel && data.usbTunnel.connected ? ' Cloud link active.' : '');
        } else if (data.mode !== 'usb') {
          usbPortName.textContent = '';
        }
        renderUsbReceiver(data.mode === 'usb' ? data.usbReceiver : null);
        renderUsbNetwork(data.mode === 'usb' && connected);
        renderBle(data);
        if (data.lastError) {
          errorLine.textContent = data.lastError;
          errorLine.classList.remove('hidden');
        } else {
          errorLine.classList.add('hidden');
        }
        dataPreview.textContent = JSON.stringify(data.data || {}, null, 2);
        btnRawData.classList.toggle('active', data.rawDataMode === true);
        btnRawData.setAttribute('aria-pressed', data.rawDataMode === true ? 'true' : 'false');
        btnConnect.disabled = connected;
        btnDisconnect.disabled = !connected;
        showWrongPort();
      })
      .catch(() => {
        connectionStatus.textContent = 'Disconnected';
        connectionStatus.className = 'status disconnected';
        btnConnect.disabled = false;
        btnDisconnect.disabled = true;
      });
  }

  // -- Wireless receiver (USB mode, when the unit on the port is one) --------
  const recvBox = $('usb-receiver');
  const recvInfo = $('usb-receiver-info');
  const recvChannel = $('usb-receiver-channel');
  const recvKey = $('usb-receiver-key');
  const recvNewKey = $('usb-receiver-newkey');
  const recvSave = $('btn-usb-receiver-save');
  const recvStatus = $('usb-receiver-status');
  let recvChannelShown = false;

  function renderUsbReceiver(r) {
    if (!recvBox) return;
    recvBox.classList.toggle('hidden', !r);
    if (!r) { recvChannelShown = false; return; }
    if (!recvChannel.options.length) {
      for (let c = 1; c <= 13; c++) {
        const o = document.createElement('option');
        o.value = String(c);
        o.textContent = String(c);
        recvChannel.appendChild(o);
      }
    }
    if (!recvChannelShown && r.channel) { recvChannel.value = String(r.channel); recvChannelShown = true; }
    let t = 'Receiver address: ' + (r.address || 'unknown') + '. ';
    if (!r.paired) t += 'Not paired yet. ';
    else if (!r.radioReady) t += 'The radio did not start. Unplug and replug it. ';
    else if (r.linked) t += 'Connected to the scoreboard device' + (r.deviceAddress ? ' (' + r.deviceAddress + ')' : '') +
      (typeof r.signal === 'number' ? ', signal ' + r.signal + ' dBm' : '') + '.';
    else t += 'Waiting for the scoreboard device. Check that it is powered on and paired with this receiver.';
    recvInfo.textContent = t;
  }

  if (recvSave) {
    recvSave.addEventListener('click', () => {
      const body = { channel: Number(recvChannel.value) };
      if (recvNewKey.checked) body.generateKey = true;
      else if (recvKey.value.trim()) body.key = recvKey.value.trim();
      recvSave.disabled = true;
      recvStatus.textContent = 'Saving…';
      fetch(API + '/usb/receiver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
        .then((res) => res.json())
        .then((data) => {
          if (!data.ok) throw new Error(data.error || 'Could not save');
          recvNewKey.checked = false;
          recvKey.value = '';
          recvStatus.textContent = 'Saved. The receiver restarts, and this page reconnects in a few seconds.' +
            (data.key ? ' New key (write it down, it is shown once): ' + data.key : '');
        })
        .catch((err) => { recvStatus.textContent = err.message; })
        .then(() => { recvSave.disabled = false; });
    });
  }

  function loadDataPath() {
    fetch(API + '/data-path')
      .then((res) => res.json())
      .then((data) => {
        if (data.dataPath) dataPathInput.value = data.dataPath;
      })
      .catch(() => {});
  }

  function saveDataPath() {
    const pathValue = dataPathInput.value.trim();
    if (!pathValue) {
      alert('Enter a folder path');
      return;
    }
    fetch(API + '/data-path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataPath: pathValue }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok) {
          if (typeof btnSavePath.dataset.saved !== 'undefined') return;
          const label = btnSavePath.textContent;
          btnSavePath.textContent = 'Saved';
          btnSavePath.dataset.saved = '1';
          setTimeout(() => {
            btnSavePath.textContent = label;
            delete btnSavePath.dataset.saved;
          }, 1500);
        } else {
          alert(data.error || 'Failed to save path');
        }
      })
      .catch((err) => alert(err.message || 'Failed to save path'));
  }

  loadCredentials();
  loadDataPath();
  refreshStats();
  const statsInterval = setInterval(refreshStats, 2000);

  btnSavePath.addEventListener('click', saveDataPath);

  btnRawData.addEventListener('click', () => {
    const nextRaw = !btnRawData.classList.contains('active');
    fetch(API + '/raw-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawData: nextRaw }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok) refreshStats();
        else alert(data.error || 'Failed to set raw data mode');
      })
      .catch((err) => alert(err.message || 'Failed to set raw data mode'));
  });

  // -- USB device mode --------------------------------------------------
  // The server owns the serial port (src/usbLink.js), so the connection
  // stays up without this page. The page only lists ports and asks the
  // server to open or close one.

  const usbWrongPort = $('usb-wrong-port');
  let usbPorts = [];
  $('usb-pro-port').innerHTML = window.ProUsb.proUsbHtml(2, true);

  // Says so when the picked port looks like the wrong one of a Pro's two USB-C ports.
  function showWrongPort() {
    // Once connected, the device answered, so the cable is not in the wrong place.
    const text = btnConnect.disabled ? '' : window.ProUsb.wrongPortHint(usbPorts.find((p) => p.path === usbPortSelect.value));
    if (usbWrongPort.textContent !== text) usbWrongPort.textContent = text;   // do not re-announce it
    usbWrongPort.classList.toggle('hidden', !text);
  }

  if (usbPortSelect) usbPortSelect.addEventListener('change', showWrongPort);

  function loadUsbPorts() {
    if (!usbPortSelect) return Promise.resolve();
    let previous = usbPortSelect.value;
    if (!previous && window.localStorage) previous = localStorage.getItem('usbPort') || '';
    usbPortSelect.innerHTML = '';
    const loading = document.createElement('option');
    loading.value = '';
    loading.textContent = 'Loading…';
    usbPortSelect.appendChild(loading);
    return fetch(API + '/usb/ports')
      .then((res) => res.json())
      .then((data) => {
        const ports = (data && data.ports) || [];
        usbPorts = ports;
        usbPortSelect.innerHTML = '';
        if (!ports.length) {
          const none = document.createElement('option');
          none.value = '';
          none.textContent = 'No USB serial devices found';
          usbPortSelect.appendChild(none);
          return;
        }
        ports.forEach((p) => {
          const opt = document.createElement('option');
          opt.value = p.path;
          const guess = window.ProUsb.portGuess(p);
          opt.textContent = (p.label ? p.label + ' — ' : '') + p.path + (guess ? ' (' + guess + ')' : '');
          usbPortSelect.appendChild(opt);
        });
        if (previous && ports.some((p) => p.path === previous)) usbPortSelect.value = previous;
        else {
          // First time: start on the Pro's right port rather than whichever came first.
          const pro = ports.filter((p) => p.likelyPro);
          if (pro.length === 1) usbPortSelect.value = pro[0].path;
        }
      })
      .catch(() => {
        usbPorts = [];
        usbPortSelect.innerHTML = '';
        const failed = document.createElement('option');
        failed.value = '';
        failed.textContent = 'Could not list USB ports';
        usbPortSelect.appendChild(failed);
      })
      .then(showWrongPort);
  }

  if (btnRefreshUsb) btnRefreshUsb.addEventListener('click', () => loadUsbPorts());
  loadUsbPorts();

  btnConnect.addEventListener('click', () => {
    const mode = getMode();
    const body = {
      mode,
      outputs: {
        json: outputJson.checked,
        txt: outputTxt.checked,
        tcp: outputTcp.checked,
        graphic: outputGraphic.checked,
      },
    };
    if (mode === 'cloud') {
      body.token = cloudToken.value.trim();
      if (saveCredentials.checked && body.token) {
        fetch(API + '/credentials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: body.token }),
        }).catch(() => {});
      }
    } else if (mode === 'local') {
      // Local device (TLS TCP) mode.
      body.tcpHost = localHost.value.trim() || undefined;
      body.tcpPort = localPort.value ? parseInt(localPort.value, 10) : undefined;
      body.apiToken = localToken.value.trim() || undefined;
    } else if (mode === 'usb') {
      body.usbPath = usbPortSelect.value || undefined;
      if (!body.usbPath) {
        alert('Pick a USB port first, or click Refresh ports.');
        return;
      }
      if (window.localStorage) localStorage.setItem('usbPort', body.usbPath);
    }
    if (mode === 'ble') {
      body.bleId = bleDeviceSelect.value || undefined;
      body.bleName = bleDeviceSelect.selectedOptions[0] ? bleDeviceSelect.selectedOptions[0].textContent : undefined;
      body.blePassword = blePassword.value;
      if (!body.bleId) {
        alert('Scan for devices and pick one first.');
        return;
      }
      if (!body.blePassword) {
        alert("Enter the device's admin password.");
        return;
      }
      if (window.localStorage) localStorage.setItem('bleDevice', body.bleId);
      bleStatus.textContent = 'Connecting… if your computer asks for a pairing passkey, enter it now.';
    }
    fetch(API + '/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((res) => res.json())
      .then((data) => {
        if (mode === 'ble') {
          blePassword.value = ''; // never keep it in the page once it has been sent
          bleStatus.textContent = data.ok ? '' : (data.error || 'Connect failed');
        }
        if (!data.ok) {
          if (mode !== 'ble') alert(data.error || 'Connect failed');
          return;
        }
        refreshStats();
      })
      .catch((err) => alert(err.message || 'Connect failed'));
  });

  btnDisconnect.addEventListener('click', () => {
    fetch(API + '/disconnect', { method: 'POST' })
      .then(() => refreshStats())
      .catch(() => refreshStats());
  });

  // -- Bluetooth device mode ---------------------------------------------
  // The server owns the Bluetooth session (src/bleLink.js). The page lists
  // devices, asks the server to connect, and sends device-management
  // requests through it.

  const BLE_PHASES = {
    starting: 'Starting Bluetooth…',
    connecting: 'Connecting… if your computer asks for a pairing passkey, enter it now.',
    authenticating: 'Signing in…',
    reconnecting: 'Link lost — reconnecting…',
  };

  function bleCall(method, params) {
    return fetch(API + '/ble/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params: params || {} }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data.ok) throw new Error(data.error || 'Request failed');
        return data.result;
      });
  }

  function loadBleDevices() {
    btnScanBle.disabled = true;
    bleScanStatus.textContent = 'Scanning…';
    let previous = bleDeviceSelect.value;
    if (!previous && window.localStorage) previous = localStorage.getItem('bleDevice') || '';
    return fetch(API + '/ble/devices')
      .then((res) => res.json())
      .then((data) => {
        if (!data.ok) throw new Error(data.error || 'Scan failed');
        const devices = data.devices || [];
        const others = typeof data.seen === 'number' ? data.seen : null;
        bleDeviceSelect.innerHTML = '';
        if (!devices.length) {
          const none = document.createElement('option');
          none.value = '';
          none.textContent = 'No devices found';
          bleDeviceSelect.appendChild(none);
          bleScanStatus.textContent = 'No ScoreRelay devices found nearby. Make sure the device is powered on and within range.' +
            (others === 0 ? ' (No Bluetooth devices at all were seen — check that Bluetooth is on.)'
              : others ? ' (Bluetooth is working: ' + others + ' other device' + (others === 1 ? '' : 's') + ' seen.)' : '');
          return;
        }
        devices.sort((a, b) => (b.rssi || -999) - (a.rssi || -999));
        devices.forEach((d) => {
          const opt = document.createElement('option');
          opt.value = d.id;
          opt.textContent = d.name + (typeof d.rssi === 'number' ? ' (' + d.rssi + ' dBm)' : '');
          bleDeviceSelect.appendChild(opt);
        });
        if (previous && devices.some((d) => d.id === previous)) bleDeviceSelect.value = previous;
        bleScanStatus.textContent = devices.length + ' found.';
      })
      .catch((err) => {
        bleScanStatus.textContent = err.message || 'Scan failed';
      })
      .then(() => { btnScanBle.disabled = false; });
  }

  btnScanBle.addEventListener('click', loadBleDevices);

  function renderBle(data) {
    const isBle = data.mode === 'ble';
    const manageShown = isBle && data.connected;
    bleManage.classList.toggle('hidden', !manageShown);
    if (manageShown && !linkLoaded) { linkLoaded = true; loadLink(); }   // once per connection
    if (!manageShown) { linkLoaded = false; hideBleBridge(); }
    if (!isBle) {
      bleStatus.textContent = '';
      return;
    }
    if (data.connected) {
      bleStatus.textContent = 'Connected to ' + (data.bleDeviceName || 'device') + '.';
    } else if (BLE_PHASES[data.blePhase]) {
      bleStatus.textContent = BLE_PHASES[data.blePhase];
    }
    const d = data.bleDevice || {};
    blePro = !!d.pro;
    const parts = [];
    if (d.deviceId) parts.push('ID ' + d.deviceId);
    if (d.firmware) parts.push('firmware ' + d.firmware);
    if (d.wifiIp) parts.push('Wi-Fi ' + d.wifiIp);
    $('ble-device-summary').textContent = parts.join(' · ');
    $('ble-password-change').classList.toggle('hidden', !data.bleMustChangePassword);
    renderRelay(data.bleRelay || { state: 'off' });
  }

  const RELAY_TEXT = {
    off: '',
    unsupported: "This device's firmware doesn't support the cloud relay.",
    not_enabled: 'Off. Turn it on to send this device\'s data to the ScoreRelay cloud through this computer. ' +
      'The device restarts, and while the relay is on it reaches the cloud through this computer instead of Wi-Fi or Ethernet.',
    not_provisioned: "This device isn't set up for the ScoreRelay cloud yet, so there is nothing to relay.",
    active: 'On. This computer is carrying the device\'s cloud connection. Keep this app running and stay in Bluetooth range.',
  };

  function renderRelay(relay) {
    let text = RELAY_TEXT[relay.state];
    if (relay.state === 'active') text += relay.connected ? ' Connected.' : ' Waiting for the device to connect…';
    if (relay.state === 'error') text = 'Problem: ' + (relay.error || 'unknown');
    setText('ble-relay-status', text || '');
    $('btn-ble-relay-on').classList.toggle('hidden', relay.state !== 'not_enabled');
    $('btn-ble-relay-off').classList.toggle('hidden', relay.state !== 'active');
  }

  function setRelay(enabled) {
    const message = enabled
      ? 'Turn on the cloud relay? The device will restart, and while it is on the device reaches the cloud only through this computer.'
      : 'Turn off the cloud relay? The device will restart.';
    if (!confirm(message)) return;
    const button = enabled ? $('btn-ble-relay-on') : $('btn-ble-relay-off');
    busy(button, () =>
      fetch(API + '/ble/relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (!data.ok) throw new Error(data.error || 'Request failed');
          setText('ble-relay-status', 'Restarting the device… it will reconnect on its own.');
        })
        .catch((err) => setText('ble-relay-status', err.message))
    );
  }

  $('btn-ble-relay-on').addEventListener('click', () => setRelay(true));
  $('btn-ble-relay-off').addEventListener('click', () => setRelay(false));

  function setText(id, text) {
    $(id).textContent = text;
  }

  function busy(button, run) {
    button.disabled = true;
    return Promise.resolve().then(run).finally(() => { button.disabled = false; });
  }

  $('btn-ble-password').addEventListener('click', () => {
    const current = $('ble-pw-current').value;
    const next = $('ble-pw-new').value;
    if (!current || !next) { alert('Enter the current and the new password.'); return; }
    busy($('btn-ble-password'), () =>
      fetch(API + '/ble/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current, next }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (!data.ok) throw new Error(data.error || 'Could not change the password');
          $('ble-pw-current').value = '';
          $('ble-pw-new').value = '';
          refreshStats();
        })
        .catch((err) => alert(err.message))
    );
  });

  $('btn-ble-wifi-scan').addEventListener('click', () => {
    setText('ble-wifi-status', 'Scanning… this can take up to 30 seconds.');
    busy($('btn-ble-wifi-scan'), () =>
      bleCall('scanWifi')
        .then((r) => {
          const select = $('ble-wifi-select');
          select.innerHTML = '';
          const nets = (r && r.networks) || [];
          nets.forEach((n) => {
            const opt = document.createElement('option');
            opt.value = n.ssid;
            opt.textContent = n.ssid + (typeof n.rssi === 'number' ? ' (' + n.rssi + ' dBm)' : '');
            select.appendChild(opt);
          });
          setText('ble-wifi-status', nets.length ? nets.length + ' networks found.' : 'No networks found.');
        })
        .catch((err) => setText('ble-wifi-status', err.message))
    );
  });

  $('btn-ble-wifi-join').addEventListener('click', () => {
    const ssid = $('ble-wifi-select').value;
    if (!ssid) { alert('Scan for networks and pick one first.'); return; }
    busy($('btn-ble-wifi-join'), () =>
      bleCall('configureWifi', { ssid, pass: $('ble-wifi-pass').value })
        .then(() => {
          $('ble-wifi-pass').value = '';
          setText('ble-wifi-status', 'Joining ' + ssid + '…');
          return pollWifiJoin();
        })
        .catch((err) => setText('ble-wifi-status', err.message))
    );
  });

  // The device applies Wi-Fi settings in the background and reports the
  // outcome through its status; wait for a verdict.
  function pollWifiJoin() {
    const started = Date.now();
    function step() {
      return bleCall('getStatus').then((s) => {
        const p = (s && s.wifi_provision) || {};
        if (p.state === 'ok') {
          setText('ble-wifi-status', 'Connected' + (p.detail ? ' (' + p.detail + ')' : '') + '.');
        } else if (p.state === 'reverted') {
          setText('ble-wifi-status', 'Could not join: ' + (p.detail || 'unknown reason') + '. The previous network was restored.');
        } else if (Date.now() - started > 45000) {
          setText('ble-wifi-status', 'Still working — check the connection test in a moment.');
        } else {
          return new Promise((r) => setTimeout(r, 1500)).then(step);
        }
      });
    }
    return step();
  }

  $('btn-ble-nettest').addEventListener('click', () => {
    const out = $('ble-nettest-result');
    out.classList.remove('hidden');
    out.textContent = 'Running… this takes up to 15 seconds.';
    busy($('btn-ble-nettest'), () => {
      function step(tries) {
        return bleCall('networkTest').then((r) => {
          if (r && r.status === 'running' && tries < 10) {
            return new Promise((res) => setTimeout(res, 2000)).then(() => step(tries + 1));
          }
          const lines = [(r && r.overall) ? 'Overall: OK' : 'Overall: problems found'];
          Object.entries((r && r.checks) || {}).forEach(([name, c]) => {
            lines.push((c.ok ? '✓ ' : '✗ ') + name.replace(/_/g, ' ') + (c.detail ? ' — ' + c.detail : ''));
          });
          out.textContent = lines.join('\n');
        });
      }
      return step(0).catch((err) => { out.textContent = err.message; });
    });
  });

  // ---- Scoreboard controller: dropdowns built from the device's own list,
  // with the port named the way it is labelled on the device.
  const Ports = window.ScoreboardPorts;
  const CTRL_FIELDS = ['manufacturer', 'model', 'sport', 'input_type'];
  const CTRL_SELECTS = { manufacturer: 'ble-ctrl-manufacturer', model: 'ble-ctrl-model', sport: 'ble-ctrl-sport', input_type: 'ble-ctrl-input' };
  let ctrlList = [];

  function readCtrlJson() {
    try { return JSON.parse($('ble-ctrl-config').value) || {}; } catch (_) { return null; }
  }

  function showPort(prefix, inputType) {
    const letter = Ports.portLetter(inputType, blePro);
    const badge = $(prefix + '-badge');
    badge.textContent = letter;
    badge.classList.toggle('hidden', !letter);
    return letter;
  }

  function renderCtrlNow(cfg) {
    const shown = !!(cfg && cfg.manufacturer);
    $('ble-ctrl-now').classList.toggle('hidden', !shown);
    if (!shown) return;
    showPort('ble-ctrl-now', cfg.input_type);
    setText('ble-ctrl-now-text', 'On the device now: ' + Ports.controllerName(cfg) + ' · ' + Ports.portLabel(cfg.input_type, blePro));
  }

  function renderCtrlPickers(current) {
    const c = Ports.cascade(ctrlList, current, blePro);
    CTRL_FIELDS.forEach((field) => {
      const select = $(CTRL_SELECTS[field]);
      select.innerHTML = '';
      const blank = document.createElement('option');
      blank.value = '';
      blank.textContent = 'Select…';
      select.appendChild(blank);
      c.options[field].forEach((o) => {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        select.appendChild(opt);
      });
      select.value = c[field];
    });
    // A Fair-Play MP-80 uses one of the Pro's two USB-C ports: show which one.
    const usb = blePro && c.input_type === 'usb_cdc';
    $('ble-ctrl-usb').classList.toggle('hidden', !usb);
    $('ble-ctrl-usb').innerHTML = usb ? window.ProUsb.proUsbHtml(1, false) : '';
    const hint = usb ? '' : Ports.portHint(c.input_type, blePro);
    $('ble-ctrl-port').classList.toggle('hidden', !hint);
    showPort('ble-ctrl-port', c.input_type);
    setText('ble-ctrl-port-text', hint);
    return c;
  }

  // A dropdown changed: narrow the others, and write the choice into the JSON,
  // which keeps the device's other settings as they were read.
  CTRL_FIELDS.forEach((field) => {
    $(CTRL_SELECTS[field]).addEventListener('change', () => {
      const picked = {};
      CTRL_FIELDS.forEach((f) => { picked[f] = $(CTRL_SELECTS[f]).value; });
      const c = renderCtrlPickers(picked);
      const cfg = readCtrlJson() || {};
      CTRL_FIELDS.forEach((f) => { cfg[f] = c[f]; });
      $('ble-ctrl-config').value = JSON.stringify(cfg, null, 2);
    });
  });

  $('ble-ctrl-config').addEventListener('input', () => {
    const cfg = readCtrlJson();
    if (cfg) renderCtrlPickers(cfg);
  });

  $('btn-ble-ctrl-load').addEventListener('click', () => {
    setText('ble-ctrl-status', 'Loading…');
    busy($('btn-ble-ctrl-load'), () =>
      bleCall('getControllerList')
        .then((r) => {
          ctrlList = (r && r.controllers) || [];
          return bleCall('getControllerConfig');
        })
        .then((cfg) => {
          $('ble-ctrl-config').value = JSON.stringify(cfg, null, 2);
          $('ble-ctrl-pickers').classList.remove('hidden');
          renderCtrlNow(cfg);
          renderCtrlPickers(cfg);
          setText('ble-ctrl-status', ctrlList.length ? '' : 'The device did not list any controllers.');
        })
        .catch((err) => setText('ble-ctrl-status', err.message))
    );
  });

  $('btn-ble-ctrl-save').addEventListener('click', () => {
    const cfg = readCtrlJson();
    if (!cfg) {
      setText('ble-ctrl-status', 'The JSON under "All settings as JSON" is not valid.');
      return;
    }
    if (CTRL_FIELDS.some((f) => !cfg[f])) {
      setText('ble-ctrl-status', 'Pick a manufacturer, model, sport and scoreboard port first.');
      return;
    }
    busy($('btn-ble-ctrl-save'), () =>
      bleCall('setControllerConfig', cfg)
        .then(() => {
          renderCtrlNow(cfg);
          const letter = Ports.portLetter(cfg.input_type, blePro);
          const usb = blePro && cfg.input_type === 'usb_cdc';
          setText('ble-ctrl-status', 'Saved.' + (letter ? ' Plug the scoreboard cable into port ' + letter + '.' : '') +
            (usb ? " Plug the MP-80's USB cable into USB-C port #1, " + window.ProUsb.PRO_USB[1].where + '.' : ''));
        })
        .catch((err) => setText('ble-ctrl-status', err.message))
    );
  });

  // ---- Ethernet bridge and cloud tunnel. Over Bluetooth the tunnel is the "Cloud relay" above.
  function networkCall(path, body) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data.ok) throw new Error(data.error || 'The request failed');
        return data;
      });
  }

  function showBridge(prefix, bridge) {
    $(prefix + '-bridge').classList.toggle('hidden', !bridge);
    if (!bridge) return;
    $(prefix + '-bridge-on').value = bridge.enabled ? 'on' : 'off';
    $(prefix + '-bridge-host').value = bridge.host;
    $(prefix + '-bridge-port').value = bridge.port;
  }

  function bridgeBody(prefix) {
    return {
      enabled: $(prefix + '-bridge-on').value === 'on',
      host: $(prefix + '-bridge-host').value.trim(),
      port: Number($(prefix + '-bridge-port').value),
    };
  }

  function hideBleBridge() {
    showBridge('ble', null);
    setText('ble-bridge-status', '');
  }

  $('btn-ble-bridge-load').addEventListener('click', () => {
    setText('ble-bridge-status', 'Loading…');
    busy($('btn-ble-bridge-load'), () =>
      networkCall('/network-outputs/read', { link: 'ble' })
        .then((r) => {
          showBridge('ble', r.bridge);
          setText('ble-bridge-status', r.bridge ? '' : 'This device does not have an Ethernet bridge output.');
        })
        .catch((err) => setText('ble-bridge-status', err.message))
    );
  });

  $('btn-ble-bridge-save').addEventListener('click', () => {
    const body = bridgeBody('ble');
    setText('ble-bridge-status', 'Saving…');
    busy($('btn-ble-bridge-save'), () =>
      networkCall('/network-outputs/bridge', { link: 'ble', ...body })
        .then((r) => {
          showBridge('ble', r.bridge);
          setText('ble-bridge-status', 'Saved. Ethernet bridge output is ' + (body.enabled ? 'on.' : 'off.'));
        })
        .catch((err) => setText('ble-bridge-status', err.message))
    );
  });

  function showUsbTunnel(tunnel) {
    $('usb-tunnel').classList.toggle('hidden', !tunnel);
    if (!tunnel) return;
    setText('usb-tunnel-now', 'On the device now: ' + (tunnel.enabled ? 'on' : 'off') +
      (tunnel.enabled && tunnel.required ? '. ScoreRelay Bridge uses it, so it stays on while the device is in Bridge mode.' : '.'));
    $('btn-usb-tunnel-on').classList.toggle('hidden', tunnel.enabled);
    $('btn-usb-tunnel-off').classList.toggle('hidden', !tunnel.enabled || tunnel.required);
  }

  function renderUsbNetwork(shown) {
    const box = $('usb-network');
    if (!shown && !box.classList.contains('hidden')) {
      showBridge('usb', null);
      showUsbTunnel(null);
      $('usb-net-password').value = '';
      setText('usb-net-status', '');
    }
    box.classList.toggle('hidden', !shown);
  }

  $('btn-usb-net-load').addEventListener('click', () => {
    setText('usb-net-status', 'Loading…');
    busy($('btn-usb-net-load'), () =>
      networkCall('/network-outputs/read', { link: 'usb', password: $('usb-net-password').value })
        .then((r) => {
          showBridge('usb', r.bridge);
          showUsbTunnel(r.tunnel);
          setText('usb-net-status', r.bridge || r.tunnel ? '' : 'This device does not have these settings.');
        })
        .catch((err) => setText('usb-net-status', err.message))
    );
  });

  $('btn-usb-bridge-save').addEventListener('click', () => {
    const body = bridgeBody('usb');
    setText('usb-net-status', 'Saving…');
    busy($('btn-usb-bridge-save'), () =>
      networkCall('/network-outputs/bridge', { link: 'usb', password: $('usb-net-password').value, ...body })
        .then((r) => {
          showBridge('usb', r.bridge);
          setText('usb-net-status', 'Saved. Ethernet bridge output is ' + (body.enabled ? 'on.' : 'off.'));
        })
        .catch((err) => setText('usb-net-status', err.message))
    );
  });

  function setUsbTunnel(enabled) {
    if (!confirm(enabled
      ? 'Turn on the cloud tunnel and restart the device?'
      : 'Turn off the cloud tunnel and restart the device? A device with no network of its own goes offline in the cloud.')) return;
    const button = enabled ? $('btn-usb-tunnel-on') : $('btn-usb-tunnel-off');
    setText('usb-net-status', 'Saving…');
    busy(button, () =>
      networkCall('/usb/tunnel', { password: $('usb-net-password').value, enabled })
        .then(() => {
          showUsbTunnel({ enabled, required: false });
          setText('usb-net-status', 'Saved. The device is restarting, and reconnects on its own in a few seconds.');
        })
        .catch((err) => setText('usb-net-status', err.message))
    );
  }

  $('btn-usb-tunnel-on').addEventListener('click', () => setUsbTunnel(true));
  $('btn-usb-tunnel-off').addEventListener('click', () => setUsbTunnel(false));

  // ---- Firmware update: the device fetches and installs it; this only asks. No progress polling while it
  // downloads (extra requests to a busy device can make the update fail); it restarts by itself and the session reconnects.
  $('btn-ble-ota-check').addEventListener('click', () => {
    $('btn-ble-ota-apply').classList.add('hidden');
    setText('ble-ota-status', 'Checking…');
    busy($('btn-ble-ota-check'), () =>
      bleCall('otaCheck')
        .then((r) => {
          const cur = r.current_version ? ' (installed: ' + r.current_version + ')' : '';
          if (r.update_available) {
            setText('ble-ota-status', 'Version ' + r.version + ' is available' + cur + '.');
            $('btn-ble-ota-apply').classList.remove('hidden');
          } else if (r.error === 'no_network') {
            setText('ble-ota-status', 'The device is not connected to a network, so it cannot check' + cur + '. A device set as a Sender cannot update this way; set it to Off first.');
          } else if (r.error) {
            setText('ble-ota-status', 'Could not check for updates (' + r.error + ')' + cur + '. Try again later.');
          } else {
            setText('ble-ota-status', 'The device is up to date' + cur + '.');
          }
        })
        .catch((err) => setText('ble-ota-status', err.message))
    );
  });
  $('btn-ble-ota-apply').addEventListener('click', () => {
    if (!confirm('Install the update now? The device downloads it, then restarts by itself. Keep it powered, and do not use it for a live event until it is back.')) return;
    busy($('btn-ble-ota-apply'), () =>
      bleCall('otaApply')
        .then(() => {
          $('btn-ble-ota-apply').classList.add('hidden');
          setText('ble-ota-status', 'Updating. This can take a few minutes; the device restarts when it is done and this page reconnects on its own.');
        })
        .catch((err) => setText('ble-ota-status', err.message))
    );
  });

  // ---- Device-to-device link (older devices without it answer with a plain error) ----
  const LINK_ROLES = { off: 'Off', tx: 'Sender', rx: 'Receiver' };
  function linkSummary(l) {
    let t = 'This device\'s address: ' + (l.mac || 'unknown') + '. Mode: ' + (LINK_ROLES[l.role] || l.role) + '.';
    if (l.configured_role !== l.role) t += ' Saved mode ' + (LINK_ROLES[l.configured_role] || l.configured_role) + ' is incomplete and not active.';
    if (l.role !== 'off') {
      if (l.tx) t += l.tx.linked ? ' Linked to the receiver.' : ' Looking for the receiver.';
      if (l.rx) t += l.rx.sender_alive ? ' Receiving from the sender.' : ' The sender is not sending.';
    }
    return t;
  }
  function loadLink() {
    return bleCall('getEspNow')
      .then((r) => {
        const l = r.espnow || {};
        setText('ble-link-info', linkSummary(l));
        $('ble-link-role').value = l.configured_role || 'off';
        $('ble-link-peer').value = l.peer_mac || '';
        $('ble-link-key').placeholder = l.key_set ? 'A key is saved. Leave empty to keep it' : 'Paste the key from the other device';
        setText('ble-link-status', '');
      })
      .catch(() => setText('ble-link-info', 'This device does not support the device-to-device link.'));
  }
  $('btn-ble-link-save').addEventListener('click', () => {
    const params = { role: $('ble-link-role').value, peer_mac: $('ble-link-peer').value.trim() };
    const key = $('ble-link-key').value.trim();
    if ($('ble-link-newkey').checked) params.generate_key = true;
    else if (key) params.key = key;
    busy($('btn-ble-link-save'), () =>
      bleCall('setEspNow', params)
        .then((r) => {
          $('ble-link-newkey').checked = false;
          $('ble-link-key').value = '';
          setText('ble-link-status', 'Saved. Restart the device to apply.' + (r.key ? ' New key (write it down, it is shown once): ' + r.key : ''));
        })
        .catch((err) => setText('ble-link-status', err.message))
    );
  });

  $('btn-ble-reboot').addEventListener('click', () => {
    if (!confirm('Restart the device? It will disconnect and reconnect on its own.')) return;
    busy($('btn-ble-reboot'), () =>
      bleCall('reboot')
        .then(() => setText('ble-action-status', 'Restarting…'))
        .catch((err) => setText('ble-action-status', err.message))
    );
  });

  function showUpdateBanner(latestVersion, url) {
    updateLink.href = url || '#';
    updateLink.textContent = 'v' + latestVersion;
    updateBanner.classList.remove('hidden');
  }

  dismissUpdate.addEventListener('click', () => updateBanner.classList.add('hidden'));

  function doUpdateCheck() {
    fetch(API + '/update-check')
      .then((res) => res.json())
      .then((data) => {
        if (data.updateAvailable && data.latestVersion && data.url) {
          showUpdateBanner(data.latestVersion, data.url);
        }
        if (data.currentVersion) versionEl.textContent = 'v' + data.currentVersion;
      })
      .catch(() => {});
  }

  checkUpdates.addEventListener('click', doUpdateCheck);
  doUpdateCheck();
})();

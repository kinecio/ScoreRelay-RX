'use strict';

const test = require('node:test');
const assert = require('node:assert');

const P = require('../public/scoreboardPorts');

const LIST = [
  { manufacturer: 'fairplay', model: 'MP80', sport: 'football', input_type: 'usb_cdc' },
  { manufacturer: 'fairplay', model: 'Proline', sport: 'basketball', input_type: 'rs422' },
  { manufacturer: 'fairplay', model: 'Proline', sport: 'basketball', input_type: 'rs232' },
  { manufacturer: 'fairplay', model: 'Proline', sport: 'football', input_type: 'rs422' },
  { manufacturer: 'daktronics', model: 'All Sport 5000', sport: 'basketball', input_type: 'cl' },
];

test('a ScoreRelay Pro names ports by the letters on its lid', () => {
  assert.strictEqual(P.portLabel('rs422', true), 'Port A');
  assert.strictEqual(P.portLabel('nevco', true), 'Port B');
  assert.strictEqual(P.portLabel('cl', true), 'Port C');
  assert.strictEqual(P.portLabel('rs232', true), 'Port D (RS-232)');
  assert.strictEqual(P.portLabel('RS485', true), 'Port D (RS-485)');
  assert.strictEqual(P.portLabel('usb_cdc', true), 'USB-C port #1');
  assert.strictEqual(P.portLetter('cl', true), 'C');
  assert.strictEqual(P.portLetter('usb_cdc', true), '');
  assert.match(P.portHint('rs422', true), /port A/);
});

test('other devices get plain input names and no letters', () => {
  assert.strictEqual(P.portLabel('rs422', false), 'RS-422');
  assert.strictEqual(P.portLabel('cl', false), 'Current loop');
  assert.strictEqual(P.portLabel('channel_3', false), 'Channel 3');
  assert.strictEqual(P.portLetter('rs422', false), '');
  assert.strictEqual(P.portHint('rs422', false), '');
});

test('controller names read like the portal', () => {
  assert.strictEqual(
    P.controllerName({ manufacturer: 'fairplay', model: 'MP80', sport: 'football' }),
    'Fair-Play MP80 Football'
  );
  assert.strictEqual(P.manufacturerName('newbrand'), 'Newbrand');
});

test('the pickers narrow step by step and keep a choice that is still offered', () => {
  const c = P.cascade(LIST, { manufacturer: 'fairplay', model: 'Proline', sport: 'basketball', input_type: 'rs232' }, true);
  assert.deepStrictEqual([c.manufacturer, c.model, c.sport, c.input_type], ['fairplay', 'Proline', 'basketball', 'rs232']);
  assert.deepStrictEqual(c.options.input_type, [
    { value: 'rs422', label: 'Port A' },
    { value: 'rs232', label: 'Port D (RS-232)' },
  ]);
  assert.deepStrictEqual(c.options.manufacturer.map((o) => o.label), ['Fair-Play', 'Daktronics']);
});

test('changing the manufacturer drops choices that no longer fit and fills single options', () => {
  const c = P.cascade(LIST, { manufacturer: 'daktronics', model: 'Proline', sport: 'football', input_type: 'rs422' }, true);
  assert.deepStrictEqual([c.model, c.sport, c.input_type], ['All Sport 5000', 'basketball', 'cl']);
  assert.strictEqual(c.options.input_type[0].label, 'Port C');
});

test('nothing is chosen until there is something to choose', () => {
  const c = P.cascade(LIST, {}, true);
  assert.deepStrictEqual([c.manufacturer, c.model, c.sport, c.input_type], ['', '', '', '']);
  assert.deepStrictEqual(P.cascade([], {}, true).options.manufacturer, []);
});

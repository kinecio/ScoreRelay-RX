'use strict';

const test = require('node:test');
const assert = require('node:assert');

const U = require('../public/proUsb');

test('a Fair-Play MP-80 goes into USB-C port #1, a computer into #2', () => {
  assert.strictEqual(U.proUsbText(1, false),
    "Plug the MP-80's USB cable into <strong>USB-C port #1</strong>, the one next to the Ethernet port. It will not work in port #2.");
  assert.strictEqual(U.proUsbText(2, true),
    'On a ScoreRelay Pro, plug the cable from the computer into <strong>USB-C port #2</strong>, the one next to port D (the 9-pin port). Port #1 is only for a Fair-Play MP-80.');
});

test('the drawing points at the port the sentence names', () => {
  for (const n of [1, 2]) {
    const svg = U.proUsbSvg(n);
    assert.ok(svg.includes('>USB-C #' + n + '<'));
    assert.ok(!svg.includes('>USB-C #' + (3 - n) + '<'));
    assert.ok(svg.includes('The arrow points at USB-C port #' + n));
    assert.ok(svg.includes('<path d="M' + { 1: 116.2, 2: 158.1 }[n] + ' 22V66"'));
  }
});

test('ports in the list say what they probably are, and warn about the wrong one', () => {
  assert.match(U.portGuess({ likelyPro: true }), /USB-C port #2/);
  assert.match(U.portGuess({ likelyReceiver: true }), /wireless receiver/);
  assert.strictEqual(U.portGuess({}), '');
  assert.match(U.wrongPortHint({ likelyReceiver: true }), /USB-C port #1\. Move it to USB-C port #2/);
  assert.strictEqual(U.wrongPortHint({ likelyPro: true }), '');
  assert.strictEqual(U.wrongPortHint(undefined), '');
});

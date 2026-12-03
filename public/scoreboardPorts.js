/**
 * Scoreboard controller choices and port names, for the Bluetooth device card.
 *
 * A ScoreRelay Pro has its scoreboard ports lettered A to D on the label on
 * its lid; the ScoreRelay portal and mobile app use the same letters. Other
 * devices have no letters, so they get a plain input name instead.
 *
 * Runs in the browser (window.ScoreboardPorts) and in Node (tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ScoreboardPorts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Keyed by the device's input_type value. RS-232 and RS-485 share the DB9
  // (port D), so their labels say which one.
  const PRO_PORTS = {
    rs422: { letter: 'A', label: 'Port A' },
    nevco: { letter: 'B', label: 'Port B' },
    cl: { letter: 'C', label: 'Port C' },
    rs232: { letter: 'D', label: 'Port D (RS-232)' },
    rs485: { letter: 'D', label: 'Port D (RS-485)' },
    usb_cdc: { letter: '', label: 'USB-C port #1' },
  };

  const INPUT_NAMES = {
    rs422: 'RS-422',
    nevco: 'NEVCO',
    cl: 'Current loop',
    rs232: 'RS-232',
    rs485: 'RS-485',
    usb_cdc: 'USB',
    wireless: 'Wireless',
  };

  const MANUFACTURER_NAMES = {
    daktronics: 'Daktronics',
    fairplay: 'Fair-Play',
    nevco: 'NEVCO',
    oes: 'OES',
    varsity: 'Varsity',
    electromech: 'Electro-Mech',
    allamerican: 'All American',
    scorerelay: 'ScoreRelay',
  };

  function capitalize(s) {
    s = String(s || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function inputOf(c) {
    return (c && (c.input_type || c.input)) || '';
  }

  /** The lid letter for an input on a ScoreRelay Pro, or '' (no letter / not a Pro). */
  function portLetter(inputType, isPro) {
    const p = PRO_PORTS[String(inputType || '').toLowerCase()];
    return isPro && p ? p.letter : '';
  }

  /** "Port A" on a ScoreRelay Pro; "RS-422", "Current loop", … elsewhere. */
  function portLabel(inputType, isPro) {
    const key = String(inputType || '').toLowerCase();
    const p = PRO_PORTS[key];
    if (isPro && p) return p.label;
    if (INPUT_NAMES[key]) return INPUT_NAMES[key];
    return String(inputType || '').replace(/^channel_(\d+)$/, 'Channel $1');
  }

  /** One sentence telling the user where the cable goes, or '' when there is nothing to plug in. */
  function portHint(inputType, isPro) {
    const p = PRO_PORTS[String(inputType || '').toLowerCase()];
    if (!isPro || !p) return '';
    return p.letter
      ? 'Plug the scoreboard cable into port ' + p.letter + '. The letter is on the label on the lid.'
      : 'Plug the scoreboard cable into USB-C port #1, the one next to the Ethernet port.';
  }

  function manufacturerName(m) {
    m = String(m || '');
    return MANUFACTURER_NAMES[m.toLowerCase()] || capitalize(m);
  }

  /** "Fair-Play MP80 Basketball" */
  function controllerName(c) {
    if (!c) return '';
    return [manufacturerName(c.manufacturer), c.model, capitalize(c.sport)].filter(Boolean).join(' ');
  }

  function uniq(values) {
    return values.filter((v, i) => v && values.indexOf(v) === i);
  }

  function pick(values, current) {
    if (values.indexOf(current) >= 0) return current;
    return values.length === 1 ? values[0] : '';
  }

  /**
   * The four dropdowns (manufacturer → model → sport → port), each narrowed to
   * what the device's own controller list allows given the choices before it.
   * A current choice that is no longer offered is dropped; a list with a
   * single option picks it.
   *
   * @param {Array<{manufacturer, model, sport, input_type}>} list from getControllerList
   * @param {{manufacturer?, model?, sport?, input_type?}} current
   * @param {boolean} isPro
   * @returns {{manufacturer, model, sport, input_type} & {options: object}}
   *   chosen values, and for each field its [{value, label}] options
   */
  function cascade(list, current, isPro) {
    current = current || {};
    const L0 = list || [];
    const mfgs = uniq(L0.map((c) => c.manufacturer));
    const manufacturer = pick(mfgs, current.manufacturer);
    const L1 = L0.filter((c) => c.manufacturer === manufacturer);
    const models = uniq(L1.map((c) => c.model));
    const model = pick(models, current.model);
    const L2 = L1.filter((c) => c.model === model);
    const sports = uniq(L2.map((c) => c.sport));
    const sport = pick(sports, current.sport);
    const inputs = uniq(L2.filter((c) => c.sport === sport).map(inputOf));
    const inputType = pick(inputs, current.input_type);
    return {
      manufacturer,
      model,
      sport,
      input_type: inputType,
      options: {
        manufacturer: mfgs.map((v) => ({ value: v, label: manufacturerName(v) })),
        model: models.map((v) => ({ value: v, label: String(v) })),
        sport: sports.map((v) => ({ value: v, label: capitalize(v) })),
        input_type: inputs.map((v) => ({ value: v, label: portLabel(v, isPro) })),
      },
    };
  }

  return { portLetter, portLabel, portHint, manufacturerName, controllerName, cascade, inputOf };
});

#!/usr/bin/env node
// Regressionstest fuer outlookHtml in app.js: Das Gefahrenwort (peakLabel,
// z. B. "Gewitter") muss ueber HAZ_CAT (hazards.js) in die Kategorie (1-7)
// und ueber CAT_GROUP (forecast.js) in die Gruppen-ID ("gth" ...) uebersetzt
// werden. Frueher wurde das Wort direkt als numerischer Schluessel in
// CAT_GROUP gesucht — das schlug immer ins Leere und fiel auf amtlichIcon
// zurueck, also stand statt des Gruppenzeichens fast immer das Warnzeichen.
// Ein unbekanntes Wort muss wie bisher auf amtlichIcon zurueckfallen.
//
// Laeuft offline: app.js wird von der Platte gelesen und in einem vm-Kontext
// mit minimalem Fake-DOM ausgefuehrt (gleiches Muster wie tests/dekarte.cjs).
// Nur im Speicher ergaenzt der Test am Ende einen Export von outlookHtml;
// die Datei selbst bleibt unveraendert. Hazards- und Forecast-Tabellen sind
// die echten Dateien, damit die Test die reale Verdrahtung prueft.
// Aufruf: node tests/outlook.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const HAZ = require('../hazards.js');
const FS = require('../forecast.js');

// ---------- Minimales Fake-DOM, damit die app.js-IIFE beim Laden durchlaeuft ----------
// Leere Ortsmenge: render() nimmt den Zweig ohne Karten, refreshAll() wird
// nicht aufgerufen — kein Netzwerkzugriff noetig.
function el() {
  return {
    hidden: false, value: '', textContent: '', innerHTML: '', className: '', title: '',
    style: { setProperty() { } },
    classList: { add() { }, remove() { }, toggle() { } },
    dataset: {}, children: [],
    appendChild() { }, remove() { }, addEventListener() { }, setAttribute() { },
    querySelector() { return null; }, focus() { }, contains() { return false; }
  };
}
const sandbox = {
  console,
  document: {
    querySelector: () => el(),
    getElementById: () => el(),
    createElement: () => el(),
    addEventListener() { },
    head: el(), title: '', hidden: false
  },
  window: {
    SelfStormHazards: HAZ,
    SelfStormForecast: FS,
    SelfStormTrend: require('../trend.js'),
    addEventListener() { }, dispatchEvent() { }
  },
  // Marker statt echtem SVG: ui("gewitter") -> "[gewitter]". So steht die
  // Gruppen-ID indirekt im HTML und der Test sieht, welche Gruppe gewaehlt wurde.
  SelfStormWx: { ui: n => '[' + n + ']' },
  localStorage: { getItem: () => null, setItem() { } },
  navigator: {},
  setInterval: () => 0, clearInterval() { }, setTimeout: () => 0
};
const ctx = vm.createContext(sandbox);

let src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const cut = src.lastIndexOf('})();');
assert.ok(cut > 0, 'app.js: Ende der IIFE gefunden');
src = src.slice(0, cut) + 'globalThis.__outlook={outlookHtml};' + src.slice(cut);
vm.runInContext(src, ctx, { filename: 'app.js' });
const { outlookHtml } = vm.runInContext('globalThis.__outlook', ctx);
assert.equal(typeof outlookHtml, 'function', 'outlookHtml aus app.js geladen');

// ---------- Unterlage: ein 24-Stunden-Fenster mit gegebener Spitzen-Gefahr ----------
const win = (peakLabel, extra) => Object.assign({
  from: 0, to: 24, score: 40, peak: 3, peakTime: '2026-12-18T14:00',
  peakLabel, official: false
}, extra || {});
const outlook = w => outlookHtml({ windows: [w] });

// Gruppe -> Icon-Marker (UI_C in app.js: gth->gewitter, wind->wind, rain->rain)
function hatGruppe(html, marker) {
  return html.includes('class="rchip-svg"') && html.includes('[' + marker + ']')
    && !html.includes('ui-i-warn');
}
function istAmtlich(html) {
  return html.includes('ui-i-warn') && html.includes('[gefahr]')
    && !html.includes('rchip-svg');
}

// ---------- 1) Gewitter/Hagel -> Kategorie 1 -> Gruppe "gth" ----------
for (const label of ['Gewitter', 'Hagel', 'Gewitter möglich', 'Hagel möglich']) {
  const html = outlook(win(label));
  assert.ok(hatGruppe(html, 'gewitter'), label + ': Gruppenzeichen "gth" statt amtlichIcon');
  assert.ok(html.includes(label), label + ': Wort steht weiter im Text');
}

// ---------- 2) Sturm -> Kategorie 2 -> Gruppe "wind" ----------
for (const label of ['Sturmböen', 'Orkanböen', 'Windböen']) {
  const html = outlook(win(label));
  assert.ok(hatGruppe(html, 'wind'), label + ': Gruppenzeichen "wind" statt amtlichIcon');
}

// ---------- 3) Starkregen -> Kategorie 3 -> Gruppe "rain" ----------
for (const label of ['Starkregen', 'kräftiger Regen']) {
  const html = outlook(win(label));
  assert.ok(hatGruppe(html, 'rain'), label + ': Gruppenzeichen "rain" statt amtlichIcon');
}

// ---------- 4) Unbekanntes Label -> bisheriger Rueckfall auf amtlichIcon ----------
for (const label of ['Vulkanausbruch', '', 'Ganz früher schon bekannt']) {
  const html = outlook(win(label));
  assert.ok(istAmtlich(html), JSON.stringify(label) + ': Rueckfall auf amtlichIcon');
}

// ---------- 5) Normalfaelle ----------
// Unter Stufe 2: kein Icon, nur "keine Gefahr in Sicht".
const ruhig = outlook(win('Gewitter', { peak: 1, score: 10 }));
assert.ok(ruhig.includes('keine Gefahr in Sicht'), 'peak < 2: keine Gefahr in Sicht');
assert.ok(!ruhig.includes('rchip-svg') && !ruhig.includes('ui-i-warn'), 'peak < 2: kein Icon');

// Amtliche Meldung: amtlichText statt Gruppenzeichen, unabhaengig vom Label.
const amtlich = outlook(win('Gewitter', { official: true }));
assert.ok(amtlich.includes('amtlich:'), 'official: "amtlich:" steht im Text');
assert.ok(istAmtlich(amtlich), 'official: amtlichIcon, kein Gruppenzeichen');

// Keine Fenster: keine Ausgabe.
assert.equal(outlookHtml({ windows: [] }), '', 'leere Fenster: leere Ausgabe');
assert.equal(outlookHtml({}), '', 'fehlende Fenster: leere Ausgabe');

// Mehrere Fenster: jedes Fenster bekommt sein eigenes Gruppenzeichen.
const mehr = outlookHtml({ windows: [win('Starkregen'), win('Sturmböen', { from: 24, to: 48 })] });
assert.ok(mehr.includes('[rain]') && mehr.includes('[wind]'), 'zwei Fenster: rain und wind');
assert.ok(!mehr.includes('ui-i-warn'), 'zwei Fenster: kein amtlichIcon');

console.log('PASS outlook.cjs — Gruppenzeichen ueber HAZ_CAT -> CAT_GROUP, Rueckfall und Normalfaelle');

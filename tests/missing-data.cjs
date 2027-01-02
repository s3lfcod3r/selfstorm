#!/usr/bin/env node
// Regressionstests fuer drei von Sven gemeldete Fehler:
//  1) Fehlende Wettercodes (null, leerer String, leeres Array, ungueltige Werte)
//     duerfen nicht ueber Number() als Code 0 (Sonne/klar) erscheinen:
//     nowLineHtml zeigt dann den neutralen Strich und KEIN Symbol.
//     Echte Codes 0 und 1 bleiben unveraendert.
//  2) Ohne gueltigen Modellcode zaehlt stormVotes (forecast.js) kein Modell;
//     der Vertrauenstext in detailsHtml sagt dann „nicht verfügbar“ statt
//     hoch/mittel. Mit gueltigen Codes bleibt alles wie bisher.
//  3) BBK-Ausfall: window.SelfStormBbkError (gesetzt von bbk.js) zeigt im
//     Warnkasten (dwdHtml) „BBK-Meldungen gerade nicht abrufbar“ — auch wenn
//     der DWD erfolgreich ist. Beim BBK-Erfolg ist das Flag wieder weg.
//     Ausserdem prueft der Test den Ladezyklus von mountBbk selbst.
//
// app.js laeuft hier in einem VM-Kontext ohne Browser und ohne Netz (Muster wie
// tests/model-response.cjs): vor den Events abgeschnitten, die Funktionen werden
// unveraendert ausgefuehrt und ueber window.__test exportiert.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const STRICH = '—';
const document = {
  readyState: 'loading',
  querySelector() { return null; },
  querySelectorAll() { return []; },
  addEventListener() { }
};
const sandbox = {
  document,
  localStorage: { getItem() { return null; }, setItem() { } },
  console,
  navigator: {},
  addEventListener() { }
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const file of ['hazards.js', 'forecast.js', 'wxicons.js', 'trend.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });
}
let source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const marker = '  // ---------- Events ----------';
assert.ok(source.includes(marker), 'Test: Event-Grenze in app.js gefunden');
source = source.slice(0, source.indexOf(marker))
  + '\n  window.__test={nowLineHtml,detailsHtml,dwdHtml};\n})();';
vm.runInContext(source, sandbox, { filename: 'app.js' });
const api = sandbox.__test;

// ---------- 1) Jetzt-Zeile: fehlender Code = Strich, kein Symbol ----------
const nowLine = code => api.nowLineHtml({ current: {
  temperature_2m: 6.5, apparent_temperature: 3.9, relative_humidity_2m: 78,
  wind_gusts_10m: 18, weather_code: code, is_day: 1
} });
const wxInner = html => {
  const m = html.match(/<span class="now-wx">([\s\S]*?)<\/span>/);
  assert.ok(m, 'Jetzt-Zeile hat now-wx-Span');
  return m[1];
};
// Normalfall: echte Codes bleiben unveraendert (Wort + eigenes SVG).
assert.ok(wxInner(nowLine(1)).includes('meist klar'), 'Normalfall Code 1: „meist klar“');
assert.ok(wxInner(nowLine(1)).includes('<svg'), 'Normalfall Code 1: Symbol da');
assert.ok(wxInner(nowLine(0)).includes('sonnig'), 'Normalfall Code 0: „sonnig“');
assert.ok(wxInner(nowLine(0)).includes('<svg'), 'Normalfall Code 0: Symbol da');
// Fehlerfaelle: genau der neutrale Strich, kein Symbol, keine Wetteraussage.
for (const bad of [null, '', '   ', [], [0], 'quatsch', -1, 100, undefined, NaN]) {
  const inner = wxInner(nowLine(bad));
  assert.equal(inner, STRICH, `${String(bad)}: jetzt nur der neutrale Strich`);
  assert.ok(!/sonnig|klar|bewölkt|Nebel|Regen|Schnee|Gewitter/.test(inner),
    `${String(bad)}: keine Wetteraussage wie „sonnig“`);
  assert.ok(!inner.includes('<svg'), `${String(bad)}: kein Symbol`);
}

// ---------- 2) Vertrauenstext: ohne gueltige Modellcodes „nicht verfügbar“ ----------
const aMini = { i0: 0, maxGust: 0, maxPr1h: 0, maxCape: 0, maxTemp: 5, minTemp: 5, minVis: 20000 };
const dwdOk = { level: 0, items: [], unknown: false, cell: '' };
const trust = con => api.detailsHtml(null, aMini, con, dwdOk);
for (const con of [null, { total: 0, warn: 0, day: null }]) {
  const html = trust(con);
  assert.ok(html.includes('Modell-Vergleich nicht verfügbar'), 'ohne gueltige Codes: „nicht verfügbar“');
  assert.ok(!html.includes('Vertrauen: hoch') && !html.includes('Vertrauen: mittel'),
    'ohne gueltige Codes: kein „Vertrauen: hoch/mittel“');
}
// Normalfall: mit gueltigen Codes bleibt die vertrauensvolle Aussage.
const hoch = trust({ total: 2, warn: 0, day: null });
assert.ok(hoch.includes('Vertrauen: hoch'), 'Normalfall: Vertrauen hoch bei Ubereinstimmung');
assert.ok(hoch.includes('keines der 2 Modelle sieht Gewitter'), 'Normalfall: Modelltext');
const mittel = trust({ total: 2, warn: 1, day: '2026-12-16T18:00' });
assert.ok(mittel.includes('Vertrauen: mittel'), 'Normalfall: Vertrauen mittel bei Uneinigkeit');
assert.ok(mittel.includes('1 von 2 Modellen sehen Gewitter'), 'Normalfall: Modelltext uneins');

// ---------- 3) Warnkasten: eigener BBK-Fehlerzustand ----------
const loc = { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' };
const warnBox = (dwd, bbkError) => {
  sandbox.SelfStormBbkError = bbkError;
  sandbox.SelfStormBbk = [];
  return api.dwdHtml(dwd, loc);
};
// DWD ok, BBK fehlgeschlagen: eigener BBK-Hinweis im Kasten.
let html = warnBox(dwdOk, true);
assert.ok(html.includes('BBK-Meldungen gerade nicht abrufbar'), 'BBK-Ausfall: Hinweis im Warnkasten');
assert.ok(!html.includes('DWD-Wetterwarnungen gerade nicht abrufbar'), 'DWD erfolgreich: kein DWD-Fehler');
// BBK-Erfolg (Flag false): der alte Fehlerzustand erscheint nicht mehr.
html = warnBox(dwdOk, false);
assert.ok(!html.includes('BBK-Meldungen gerade nicht abrufbar'), 'BBK ok: kein Fehlertext');
assert.ok(!html.includes('gerade nicht abrufbar'), 'Normalfall ohne Ausfall: Kasten bleibt stumm');
// DWD und BBK gleichzeitig ausgefallen: beide Hinweise stehen im Kasten.
const dwdFail = { level: 0, items: [], unknown: true };
html = warnBox(dwdFail, true);
assert.ok(html.includes('DWD-Wetterwarnungen gerade nicht abrufbar'), 'DWD-Ausfall: Hinweis da');
assert.ok(html.includes('BBK-Meldungen gerade nicht abrufbar'), 'BBK-Ausfall: Hinweis da');
// Eine amtliche DWD-Meldung da + BBK-Ausfall: der BBK-Hinweis bleibt sichtbar.
const dwdMitMeldung = { level: 4, cell: 'Hamburg', unknown: false, items: [
  { event: 'Sturm', sev: 'severe', onset: '2026-12-16T18:00:00+01:00',
    expires: '2026-12-16T20:00:00+01:00', instruction: 'Bleiben Sie drinnen' }
] };
html = warnBox(dwdMitMeldung, true);
assert.ok(html.includes('Sturm'), 'amtliche Meldung wird gezeigt');
assert.ok(html.includes('BBK-Meldungen gerade nicht abrufbar'),
  'BBK-Hinweis auch bei vorhandenen Meldungen');

// ---------- 4) mountBbk: Fehlerflag beim Ladezyklus setzen und loeschen ----------
const { mountBbk } = require('../bbk.js');
async function bbkZyklus() {
  const updates = [];
  const button = { disabled: false, addEventListener(type, fn) { if (type === 'click') this.click = fn; } };
  const root = { querySelector: sel => sel === '[data-bbk-refresh]' ? button : null };
  const names = ['window', 'document', 'fetch', 'setInterval'];
  const previous = Object.fromEntries(names.map(n => [n, global[n]]));
  let fail = false;
  const aktive = [{ id: 'erfundene-testwarnung', i18nTitle: { de: 'Testwarnung' },
    startDate: '2020-01-01T00:00:00Z', expiresDate: '2999-01-01T00:00:00Z',
    severity: 'Minor', type: 'Alert' }];
  global.window = {
    BbkView: { update(items, state) { updates.push({ items, state }); } },
    BbkGeo: { loadGeometries: async items => items.map(i => ({ ...i, geometryStatus: 'ready' })) },
    dispatchEvent() { }
  };
  global.document = { hidden: true, addEventListener() { } };
  global.setInterval = () => 0;
  global.fetch = async () => {
    if (fail) throw new Error('offline');
    return { ok: true, json: async () => aktive };
  };
  const waitFor = async pred => {
    for (let i = 0; i < 30 && !pred(); i++) await new Promise(r => setImmediate(r));
    assert.ok(pred(), 'BBK-Ladezyklus erreicht den erwarteten Zustand');
  };
  try {
    mountBbk(root);
    await waitFor(() => updates.some(x => x.state === 'ready'));
    assert.equal(global.window.SelfStormBbkError, false, 'BBK-Erfolg: Fehlerflag false');
    assert.equal(global.window.SelfStormBbk.length, 1, 'BBK-Erfolg: Meldungen da');
    fail = true;
    button.click();
    await waitFor(() => updates.some(x => x.state === 'error'));
    assert.equal(global.window.SelfStormBbkError, true, 'BBK-Ausfall: Fehlerflag true');
    assert.deepEqual(global.window.SelfStormBbk, [], 'BBK-Ausfall: alte Meldungen weg');
    fail = false;
    button.click();
    await waitFor(() => updates.filter(x => x.state === 'ready').length >= 2);
    assert.equal(global.window.SelfStormBbkError, false, 'BBK-Erfolg nach Ausfall: Flag wieder false');
    assert.equal(global.window.SelfStormBbk.length, 1, 'BBK-Erfolg nach Ausfall: Meldungen wieder da');
  } finally {
    for (const n of names) {
      if (previous[n] === undefined) delete global[n]; else global[n] = previous[n];
    }
  }
}

(async () => {
  await bbkZyklus();
  console.log('PASS missing-data');
})().catch(e => { console.error(e); process.exitCode = 1; });

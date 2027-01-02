#!/usr/bin/env node
// Regressionstest fuer nowcastHtml (app.js): fehlende Minutenwerte.
//
// Gemeldeter Fehler: ein einziger fehlender Minutenwert (null) liess den
// ganzen Nowcast auf "Minutenwerte nicht verfügbar" zusammenbrechen.
// Gewuenscht:
//   - Fehlende Werte werden weder als Regen noch als Trockenheit gezaehlt.
//   - Sind noch gueltige Werte da, arbeitet die Prognose weiter — mit klar
//     gekennzeichneten unbekannten Abschnitten (Text + Diagramm).
//   - Minutenangaben (Beginn/Ende) nur, wenn alle dazwischenliegenden Slots
//     lueckenlos bekannt sind; sonst "Beginn unsicher" / "hält vorerst an".
//   - Nur wenn GAR KEIN gueltiger Wert da ist, bleibt "Minutenwerte nicht
//     verfügbar".
//
// Die echte app.js läuft hier in einem VM-Kontext ohne Browser und ohne Netz
// (Muster wie tests/model-response.cjs): vor den Events abgeschnitten, die
// Funktion wird unveraendert ausgefuehrt und ueber window.__test exportiert.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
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
  + '\n  window.__test={nowcastHtml};\n})();';
vm.runInContext(source, sandbox, { filename: 'app.js' });
const api = sandbox.__test;

// Zukuenftige absolute Zeitstrings: nowIndex liefert dann Index 0, der Test
// sieht also immer die komplette uebergebene Reihe (unabhaengig von der
// Systemzeit und Zeitzone).
function fcWith(precipitation) {
  const t0 = Date.now() + 3600000;
  const n = Array.isArray(precipitation) ? precipitation.length : 8;
  const time = Array.from({ length: n }, (_, i) => new Date(t0 + i * 15 * 60000).toISOString());
  const fc = {
    utc_offset_seconds: 0,
    current: { is_day: 1, weather_code: 1 },
    minutely_15: { time }
  };
  if (precipitation !== undefined) fc.minutely_15.precipitation = precipitation;
  return fc;
}
const nowcast = precip => api.nowcastHtml(fcWith(precip));
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- Normalfaelle: vollstaendige Reihen verhalten sich wie bisher ----------
{
  const html = nowcast([0, 0, 0, 0, 0, 0, 0, 0]);
  assert.ok(html.includes('nowcast dry'), 'Normalfall trocken: dry-Klasse');
  assert.ok(text(html).includes('Kein Regen in der nächsten Stunde'), 'Normalfall trocken: Meldung');
  assert.ok(!text(html).includes('unvollständig'), 'Normalfall trocken: kein Unvollständig-Hinweis');
}
{
  const html = nowcast([0.5, 0.5, 0, 0, 0, 0, 0, 0]);
  assert.ok(text(html).includes('Regen — lässt in ~30 Min nach'), 'Normalfall Regen: Ende nach 30 Min');
  assert.ok(!text(html).includes('unvollständig'), 'Normalfall Regen: kein Unvollständig-Hinweis');
  assert.ok(html.includes('nc-svg'), 'Normalfall Regen: Diagramm da');
  assert.ok(!html.includes('stroke-dasharray'), 'Normalfall Regen: kein unbekannter Slot');
}
{
  const html = nowcast([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  assert.ok(text(html).includes('Regen — hält vorerst an'), 'Normalfall Dauerregen: haelt an');
}
{
  const html = nowcast([0, 0, 0, 0.4, 0, 0, 0, 0]);
  assert.ok(text(html).includes('Regen in ~45 Min'), 'Normalfall kommender Regen: Beginn nach 45 Min');
}
console.log('PASS  Normalfaelle (vollstaendige Reihen) unveraendert');

// ---------- Fehlerfaelle: ein einzelner fehlender Wert bricht nicht ab ----------
// Mitten in einer trockenen Reihe: Nowcast bleibt, unbekannter Slot wird
// gekennzeichnet, kein Regen und kein sicheres Trocken wird behaupten.
{
  const html = nowcast([0, 0, null, 0, 0, 0, 0, 0]);
  const t = text(html);
  assert.ok(!t.includes('Minutenwerte nicht verfügbar'), 'Regression: Nowcast bricht nicht komplett ab');
  assert.ok(t.includes('Kein Regen erkennbar'), 'nur erkannter Regen-status, nicht "kein Regen"');
  assert.ok(t.includes('Minutenwerte unvollständig'), 'unbekannter Abschnitt ist gekennzeichnet');
  assert.ok(!t.includes('Kein Regen in der nächsten Stunde'), 'kein unbelegtes "kein Regen"');
  assert.ok(!t.includes('Regen in ~') && !t.includes('Regen —'), 'fehlender Wert wird nicht als Regen gedeutet');
  assert.ok(html.includes('nowcast dry'), 'trockene Sicht bleibt');
}
// Leere Strings und ungueltige Werte zaehlen wie null (kein Code 0).
{
  const html = nowcast([0, '', 'quatsch', 0, 0, 0, 0, 0]);
  const t = text(html);
  assert.ok(t.includes('Kein Regen erkennbar') && t.includes('Minutenwerte unvollständig'),
    'leerer String/ungueltiger Wert wie null behandelt');
  assert.ok(!t.includes('Minutenwerte nicht verfügbar'), 'kein kompletter Abbruch');
}
// Fehlender Wert NACH Regenbeginn: Ende nicht erfinden, Luecke markieren.
{
  const html = nowcast([0.5, null, 0, 0, 0, 0, 0, 0]);
  const t = text(html);
  assert.ok(!t.includes('Minutenwerte nicht verfügbar'), 'Regression: Nowcast bricht nicht komplett ab');
  assert.ok(t.includes('Regen — hält vorerst an'), 'Regen jetzt bekannt: haelt vorerst an');
  assert.ok(!t.includes('lässt in ~'), 'Ende nicht erfunden, weil Slot dahinter unbekannt');
  assert.ok(t.includes('Minutenwerte unvollständig'), 'Luecke gekennzeichnet');
  assert.ok(html.includes('stroke-dasharray'), 'unbekannter Slot im Diagramm gestrichelt markiert');
  const svg = html.match(/<svg class="nc-svg"[\s\S]*?<\/svg>/)[0];
  assert.equal((svg.match(/<rect/g) || []).length, 8, 'alle 8 Slots im Diagramm');
}
// Luecke VOR Regenbeginn: Beginn nicht erfinden.
{
  const html = nowcast([0, null, 0.4, 0, 0, 0, 0, 0]);
  const t = text(html);
  assert.ok(t.includes('Regen — Beginn unsicher'), 'Regen da, Beginn hinter Luecke unsicher');
  assert.ok(!t.includes('Regen in ~'), 'kein erfundener Beginn');
  assert.ok(t.includes('Minutenwerte unvollständig'), 'Luecke gekennzeichnet');
  assert.ok(html.includes('stroke-dasharray'), 'unbekannter Slot gestrichelt');
}
// Erster Wert fehlt, Rest trocken: jetzt unbekannt, danach kein Regen erkennbar.
{
  const html = nowcast([null, 0, 0, 0, 0, 0, 0, 0]);
  const t = text(html);
  assert.ok(!t.includes('Minutenwerte nicht verfügbar'), 'Regression: Nowcast bricht nicht komplett ab');
  assert.ok(t.includes('Kein Regen erkennbar') && t.includes('Minutenwerte unvollständig'),
    'jetzt unbekannt gekennzeichnet, Rest trocken');
  assert.ok(!t.includes('Kein Regen in der nächsten Stunde'), 'jetzt nicht als trocken behaupten');
}
// Erster Wert fehlt, Regen später: Beginn unsicher statt "Regen in ~X Min".
{
  const html = nowcast([null, 0, 0, 0.4, 0, 0, 0, 0]);
  const t = text(html);
  assert.ok(t.includes('Regen — Beginn unsicher'), 'Regen da, Beginn unsicher (erster Slot fehlt)');
  assert.ok(!t.includes('Regen in ~'), 'kein erfundener Beginn');
}
// Nur EIN gueltiger Wert, der Regen zeigt: Prognose arbeitet weiter.
{
  const html = nowcast([null, null, null, null, null, null, null, 0.4]);
  const t = text(html);
  assert.ok(!t.includes('Minutenwerte nicht verfügbar'), 'auch ein einziger gueltiger Wert reicht zum Weiterarbeiten');
  assert.ok(t.includes('Regen — Beginn unsicher') && t.includes('Minutenwerte unvollständig'),
    'Regen erkennbar, alles andere gekennzeichnet');
}
console.log('PASS  Fehlende Werte: Nowcast arbeitet weiter mit gekennzeichneten Luecken');

// ---------- Vollstaendiger Ausfall: Fallback bleibt ----------
{
  const html = nowcast([null, null, null, null, null, null, null, null]);
  const t = text(html);
  assert.ok(t.includes('Minutenwerte nicht verfügbar'), 'ohne gueltigen Wert: Fallback');
  assert.ok(!t.includes('Kein Regen'), 'kein Trockenversprechen');
  assert.ok(!t.includes('Regen'), 'kein Regenversprechen');
}
{
  const html = api.nowcastHtml(fcWith(undefined));   // precipitation-Feld fehlt ganz
  assert.ok(text(html).includes('Minutenwerte nicht verfügbar'), 'ohne precipitation-Array: Fallback');
}
console.log('PASS  Vollstaendiger Ausfall: „Minutenwerte nicht verfügbar“');

console.log('PASS nowcast');

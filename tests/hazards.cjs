// Tests fuer die gemeinsame Gefahren-Heuristik (hazards.js).
// Laedt die selben reinen Funktionen, die Webseite (Browser) und
// map/build-grid.mjs (Node) nutzen.
const assert = require('node:assert/strict');
const H = require('../hazards.js');

// Helper: Labels aller Treffer einer Stunde
const labels = (code, cape, gust, pr, temp, snow, vis) =>
  H.hazardHits(code, cape, gust, pr, temp, snow, vis).map(x => x[0] + ':' + x[1]);
const has = (arr, label) => arr.some(x => x.endsWith(label));

// ---------- Schwellwerte: Hagel / Gewitter ----------
assert.ok(has(labels(96, 0, 0, 0, 20, 0, 0), 'Hagel'), 'code 96 -> Hagel');
assert.ok(has(labels(99, 0, 0, 0, 20, 0, 0), 'Hagel'), 'code 99 -> Hagel');
assert.ok(has(labels(95, 1600, 0, 0, 20, 0, 0), 'Gewitter'), 'code 95 + hohes CAPE -> Gewitter');
assert.ok(!has(labels(95, 500, 0, 0, 20, 0, 0), 'Hagel'), 'code 95 ohne CAPE != Hagel');
assert.ok(has(labels(0, 1200, 0, 0, 20, 0, 0), 'Hagel möglich'), 'CAPE >= 1200 -> Hagel möglich');
assert.ok(has(labels(0, 800, 0, 0, 20, 0, 0), 'Gewitter möglich'), 'CAPE >= 800 -> Gewitter möglich');
assert.ok(!has(labels(0, 799, 0, 0, 20, 0, 0), 'Gewitter möglich'), 'CAPE < 800 -> nichts');

// ---------- Schwellwerte: Wind ----------
assert.ok(has(labels(0, 0, 90, 0, 20, 0, 0), 'Orkanböen'), 'Böen >= 90');
assert.ok(has(labels(0, 0, 70, 0, 20, 0, 0), 'Sturmböen'), 'Böen >= 70');
assert.ok(has(labels(0, 0, 55, 0, 20, 0, 0), 'Windböen'), 'Böen >= 55');
assert.ok(!has(labels(0, 0, 54, 0, 20, 0, 0), 'Windböen'), 'Böen < 55 -> nichts');

// ---------- Schwellwerte: Regen / Hitze ----------
assert.ok(has(labels(0, 0, 0, 15, 20, 0, 0), 'Starkregen'), 'pr >= 15');
assert.ok(has(labels(0, 0, 0, 5, 20, 0, 0), 'kräftiger Regen'), 'pr >= 5');
assert.ok(has(labels(0, 0, 0, 0, 33, 0, 0), 'starke Hitze'), 'temp >= 33');
assert.ok(has(labels(0, 0, 0, 0, 36, 0, 0), 'starke Hitze'), 'temp 36');
assert.ok(has(labels(0, 0, 0, 0, 30, 0, 0), 'Hitze'), 'temp >= 30');
assert.ok(!has(labels(0, 0, 0, 0, 29, 0, 0), 'Hitze'), 'temp < 30 -> keine Hitze');
// Stufe 3 beginnt genau bei der amtlichen Hitze-Marke 33 C, nicht frueher.
assert.ok(!has(labels(0, 0, 0, 0, 32.9, 0, 0), 'starke Hitze'), 'temp 32,9 -> keine Stufe-3-Hitze');
assert.ok(has(labels(0, 0, 0, 0, 32.9, 0, 0), 'Hitze'), 'temp 32,9 -> Stufe 2 Hitze');
// Die Warnung darf nicht hoeher sein als ihr Beleg: 30..32,9 C bleibt Stufe 2.
for (const t of [30, 31, 32, 32.9]) {
  const hit = labels(0, 0, 0, 0, t, 0, 0).find((x) => x.endsWith('Hitze'));
  assert.ok(hit === '2:Hitze', `temp ${t} -> 2:Hitze, nicht ${hit}`);
}

// ---------- Schwellwerte: Frost / Glätte / Schnee / Nebel ----------
assert.ok(has(labels(66, 0, 0, 0, -1, 0, 0), 'Glatteis'), 'code 66 -> Glatteis');
assert.ok(has(labels(67, 0, 0, 0, -1, 0, 0), 'Glatteis'), 'code 67 -> Glatteis');
assert.ok(has(labels(0, 0, 0, 0.5, 0, 0, 0), 'Glättegefahr'), 'Regen knapp unter 0 Grad -> Glättegefahr');
assert.ok(!has(labels(0, 0, 0, 0.5, 5, 0, 0), 'Glättegefahr'), 'Regen bei 5 Grad != Glätte');
assert.ok(has(labels(0, 0, 0, 0, -12, 0, 0), 'strenger Frost'), 'temp <= -10');
assert.ok(has(labels(0, 0, 0, 0, -6, 0, 0), 'Frost'), 'temp <= -5');
assert.ok(has(labels(75, 0, 0, 0, -2, 6, 0), 'starker Schneefall'), 'Schneefall stark');
assert.ok(has(labels(71, 0, 0, 0, -2, 1, 0), 'Schneefall'), 'Schneefall leicht');
assert.ok(has(labels(86, 0, 0, 0, -2, 8, 0), 'starker Schneefall'), 'code 86 mit 8 cm/h -> stark');
assert.ok(!has(labels(75, 0, 0, 0, -2, 0.5, 0), 'starker Schneefall'), 'code 75 OHNE Menge != starker Schneefall');

// ---------- Schneestufe braucht eine Menge als Beleg (E5-Befund 2026-12-17) ----------
// In E5 (Orkan Paul, 13.01.2017 20:00) meldete der Wettercode 75 "starker
// Schneefall" bei 1,05 cm/h und +2,5 °C — Matsch, aber die Karte stand auf
// Stufe 3 "Warnung". Der Code allein traegt diese Stufe nicht.
assert.ok(has(labels(75, 0, 0, 2.3, 2.5, 1.05, 8000), 'Schneefall'), 'E5-Stunde bleibt Schneefall Lv2');
assert.ok(!has(labels(75, 0, 0, 2.3, 2.5, 1.05, 8000), 'starker Schneefall'), 'E5-Stunde != starker Schneefall');
assert.ok(!labels(75, 0, 0, 2.3, 2.5, 1.05, 8000).some(x => x.startsWith('3:')), 'E5-Stunde hebt nicht auf Lv3');
assert.ok(has(labels(86, 0, 0, 0, -4, 5, 0), 'starker Schneefall'), 'code 86 mit genau 5 cm/h -> stark');
assert.ok(!has(labels(86, 0, 0, 0, -4, 4.9, 0), 'starker Schneefall'), '4,9 cm/h bleibt Lv2');
// Der Code allein darf auch bei 86 keine Stufe 3 erfinden
assert.ok(!has(labels(86, 0, 0, 0, -4, 0.2, 0), 'starker Schneefall'), 'code 86 mit 0,2 cm/h != stark');
// Wind gegen Schnee: die Sortierung war nie das Problem — ein echter Sturm gewinnt
const sturmUndSchnee = H.topHazard(H.hazardHits(75, 0, 95, 2, -1, 6, 8000));
assert.equal(sturmUndSchnee.label, 'Orkanböen', 'Orkan + schwerer Schnee -> Orkanböen zuerst');
const massigerSturm = H.topHazard(H.hazardHits(71, 0, 60, 1, -1, 2, 8000));
assert.ok(massigerSturm.lv >= 2, 'massiger Sturm mit Schnee bleibt eine Meldung');
assert.ok(has(labels(0, 0, 0, 0, 5, 0, 100), 'dichter Nebel'), 'Sicht < 200 m');
assert.ok(has(labels(0, 0, 0, 0, 5, 0, 500), 'Nebel'), 'Sicht < 1000 m');
assert.ok(!has(labels(0, 0, 0, 0, 5, 0, 0), 'Nebel'), 'Sicht 0 ohne Code != Nebel');

// ---------- Fehlende Temperatur (PRUEFBERICHT-Befund) ----------
// null/NaN darf nicht als 0 Grad zaehlen: kein Frost, keine Hitze, keine Glättegefahr.
for (const bad of [null, undefined, NaN]) {
  const l = labels(0, 0, 0, 0.5, bad, 0, 0);
  assert.ok(!has(l, 'Glättegefahr'), `temp ${bad} -> keine Glättegefahr`);
  assert.ok(!has(l, 'Frost') && !has(l, 'strenger Frost'), `temp ${bad} -> kein Frost`);
  assert.ok(!has(l, 'Hitze') && !has(l, 'starke Hitze'), `temp ${bad} -> keine Hitze`);
}
// ... aber Glatteis per Wettercode bleibt unabhaengig von der Temperatur
assert.ok(has(labels(66, 0, 0, 0, null, 0, 0), 'Glatteis'), 'code 66 + fehlende temp -> Glatteis');
// Stunde mit null temp liefert weiterhin andere Gefahren
assert.ok(has(labels(0, 0, 80, 0, null, 0, 0), 'Sturmböen'), 'Wind trotz fehlender temp');

// ---------- hourValues / hourHazard ----------
const hour = {
  time: ['2026-12-10T10:00', '2026-12-10T11:00'],
  weather_code: [95, 0], cape: [1600, 0], wind_gusts_10m: [0, 0],
  precipitation: [0, 0], snowfall: [0, 0], visibility: [10000, 10000]
  // temperature_2m fehlt bewusst
};
const hv = H.hourValues(hour, 0);
assert.strictEqual(hv.temp, null, 'hourValues: fehlende temp bleibt null');
assert.ok(H.hourHazard(hour, 0).label === 'Gewitter', 'hourHazard ohne temp');

// ---------- topHazard ----------
const top = H.topHazard([[2, 'Windböen'], [4, 'Hagel'], [3, 'Starkregen']]);
assert.strictEqual(top.lv, 4, 'topHazard waehlt hoechsten Level');
assert.strictEqual(top.label, 'Hagel', 'topHazard Label');
assert.strictEqual(top.cat, H.HAZ_CAT['Hagel'], 'topHazard Kategorie');
assert.strictEqual(H.topHazard([]).lv, 0, 'leere Hits -> Level 0');

// ---------- analyze (ganzblok-Beispiel) ----------
const fc = { hourly: {
  time: ['2026-12-10T10:00', '2026-12-10T11:00', '2026-12-10T12:00'],
  weather_code: [0, 96, 0], cape: [0, 2000, 0], wind_gusts_10m: [60, 0, 0],
  precipitation: [0, 2, 0], temperature_2m: [20, 15, 20], snowfall: [0, 0, 0], visibility: [9999, 9999, 9999]
} };
const a = H.analyze(fc);
assert.strictEqual(a.peak, 4, 'analyze: Peak aus Hagel-Stunde');
assert.strictEqual(a.peakLabel, 'Hagel', 'analyze: Peak-Label');
assert.strictEqual(a.events.length >= 2, true, 'analyze: mehrere Ereignisse (Hagel + Windböen + Hagel möglich)');
assert.ok(a.tags.has('Hagel') && a.tags.has('Windböen'), 'analyze: Tags gesammelt');

// ---------- Konsistenz: jedes Label hat Advice + Kategorie ----------
const allLabels = new Set();
for (const cape of [0, 800, 1200, 1500]) for (const gust of [0, 55, 70, 90])
for (const pr of [0, 5, 15]) for (const temp of [-12, -6, 0, 0.5, 20, 30, 36, null])
for (const code of [0, 66, 71, 75, 85, 95, 96, 99, 45]) for (const snow of [0, 1, 5])
for (const vis of [0, 100, 500, 9999])
  H.hazardHits(code, cape, gust, pr, temp, snow, vis).forEach(x => allLabels.add(x[1]));
for (const l of allLabels) {
  assert.ok(H.HAZ_ADVICE[l], `Advice fehlt fuer ${l}`);
  assert.ok(H.HAZ_CAT[l] >= 1 && H.HAZ_CAT[l] <= 7, `Kategorie fehlt/ungueltig fuer ${l}`);
}
// Alle Labels aus HAZ_CAT werden auch wirklich erzeugt?
const produced = allLabels;
for (const l of Object.keys(H.HAZ_CAT))
  assert.ok(produced.has(l) || ['Hagel', 'Gewitter'].includes(l), `HAZ_CAT-Eintrag ${l} wird nie erzeugt`);

console.log('PASS hazards');
// Test fuer trend.js — die zwei Ansichten von "So geht es weiter".
// trend.js ist eine reine Funktion (Tage hinein, HTML heraus), laeuft deshalb
// hier ohne Browser. Gezaehlt wird, was im echten Leben kaputtgehen kann:
//   - beide Ansichten zeigen wirklich alle acht Tage und die Zahlen des Kerns
//   - keine Ansicht traegt eine Farbe oder ein Wort der Stufenskala
//   - ein Symbol gibt es nur, wenn beide Modelle denselben Wettercode melden
//   - die Regen-Prozentzahl folgt dem hoechsten Modellwert, "bis" nur bei Uneins
//   - die Fusszeile erfindet keinen Konsens in Prozent
//   - zu wenige Tage = keine Zeile statt einer halben Aussage
// Aufruf: node tests/trend.cjs
'use strict';
const assert = require('node:assert/strict');
const T = require('../trend.js');
const F = require('../forecast.js');

// ---------- Unterlage: echte Kern-Funktion, keine erfundene Form ----------
// 12 Tage, weil die Ansicht Index 4..11 zeigt (Tag 5-12) — dieselbe Fensterwahl
// wie in app.js, damit der Test nicht an einer anderen Tageszahl haengt.
// Wettercodes gemischt: gleiche geben ein Symbol, verschiedene "Wetter uneins".
const daily = {
  time: ['2026-12-17','2026-12-18','2026-12-19','2026-12-20','2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28'],
  temperature_2m_max_ecmwf_ifs025: [7,6,5,6, 5,6,5,4,6,4,5,6],
  temperature_2m_min_ecmwf_ifs025: [2,1,0,1, 0,1,0,-1,1,-1,-2,0],
  precipitation_sum_ecmwf_ifs025: [1,0,0,1, 0,1,0,0,2,0,0,5],
  weather_code_ecmwf_ifs025:      [3,3,1,3, 3,61,3,61,3,61,51,1],
  precipitation_probability_max_ecmwf_ifs025: [10,8,5,12, 22,55,18,70,12,25,9,48],
  temperature_2m_max_gfs_seamless: [7,6,5,6, 5,6,7,4,12,4,5,12],
  temperature_2m_min_gfs_seamless: [2,1,0,1, 0,1,1,-1,3,-1,-2,2],
  precipitation_sum_gfs_seamless: [0,0,1,0, 0,0,1,0,0,0,0,3],
  weather_code_gfs_seamless:      [3,1,1,3, 3,80,3,61,3,45,51,45],
  precipitation_probability_max_gfs_seamless: [12,6,5,20, 22,62,18,62,12,25,9,60]
};
const TAGE = F.trendDays(daily, ['ecmwf_ifs025','gfs_seamless'], 4, 11);
const ctx = extra => Object.assign({ tage: TAGE, modelle: ['ecmwf_ifs025','gfs_seamless'], von: 4, bis: 11 }, extra || {});
const karte = (h, datum) => h.match(new RegExp('<div class="tr-k"[^>]*data-tday="' + datum + '"[\\s\\S]*?</div></div>'))[0];
assert.equal(TAGE.length, 8, 'Unterlage: acht Tage aus dem echten Kern');
const OFFENE = TAGE.filter(t => t.spread >= 4);
assert.ok(OFFENE.length >= 2, 'Unterlage: offene Tage dabei');

// ---------- 1) Umschalter: genau zwei Ansichten, Standard K ----------
assert.deepEqual(T.IDS, ['K','D'], 'genau die zwei Ansichten K und D');
assert.equal(T.STANDARD, 'K', 'Standard ist K (Tageskarten)');
assert.equal(T.ANSICHTEN.length, 2, 'ANSICHTEN und IDS gleich lang');
assert.ok(T.ANSICHTEN.every(a => a.name && a.kurz), 'jede Ansicht hat Namen und Kurztext');
assert.ok(T.isAnsicht('K') && T.isAnsicht('D'), 'gueltige IDs werden erkannt');
// Die zehn alten Ansichten muessen abgelehnt werden — sonst liegt im Browser
// mancher eine "A" im localStorage und die App will eine Ansicht fuer null bauen.
for (const alt of ['A','B','C','E','F','G','H','I','J'])
  assert.ok(!T.isAnsicht(alt), 'alte Ansicht ' + alt + ' ist weg (abgelehnt, faellt auf K zurueck)');
assert.ok(!T.isAnsicht('') && !T.isAnsicht(null) && !T.isAnsicht(undefined),
  'unbekannte Ansichten abgelehnt (sonst landet "undefined" im localStorage)');

// ---------- 2) Jede Ansicht zeigt alle acht Tage ----------
for (const id of T.IDS) {
  const h = T.render(id, ctx());
  assert.ok(h.length > 200, id + ': Ansicht liefert Inhalt');
  assert.equal((h.match(/data-tday=/g) || []).length, 8, id + ': alle acht Tage sichtbar');
  for (const d of TAGE) assert.ok(h.includes('data-tday="' + d.date + '"'), id + ': Tag ' + d.date + ' ist da');
  assert.ok(h.includes('data-trv="' + id + '"'), id + ': Ansicht am Container erkennbar');
  assert.ok(T.notiz(id).includes('keine Warnung'), id + ': Kopfnote sagt "keine Warnung"');
  assert.equal((h.match(/data-offen=/g) || []).length, OFFENE.length,
    id + ': offene Tage so oft markiert wie der Kern sie zaehlt');
}

// ---------- 3) Keine Stufenfarbe, kein Stufenwort, kein Score ----------
const STUFEN = ['f4c534','f5892f','e5484d','3fb56b','244, 197, 52','245, 137, 47','229, 72, 77','63, 181, 107'];
for (const id of T.IDS) {
  const h = T.render(id, ctx()).toLowerCase();
  for (const c of STUFEN) assert.ok(!h.includes(c), id + ': keine Stufenfarbe ' + c);
  const ohne = h.replace(/keine warnung/g, '');
  assert.ok(!ohne.includes('warnung'), id + ': "Warnung" nur verneint');
  for (const w of ['unwetter','beobachten']) assert.ok(!ohne.includes(w), id + ': kein Stufenwort ' + w);
  assert.ok(!/score/i.test(ohne), id + ': kein Score');
}

// ---------- 4) Ansicht K: eine Karte pro Tag, mit dem, was das Bild verspricht ----------
const hK = T.render('K', ctx());
assert.equal((hK.match(/<div class="tr-k"/g) || []).length, 8, 'K: acht Karten');
// 21.12.: beide Modelle Code 3 -> Symbol + Wort
const k5 = karte(hK, '2026-12-21');
assert.ok(/<div class="tr-k-s"[^>]*>[^<—]/.test(k5), 'K: einhelliger Code zeigt ein Symbol');
assert.ok(k5.includes('bedeckt'), 'K: Wort zum Code ("bedeckt")');
assert.ok(!k5.includes('data-uneins'), 'K: einhelliger Tag ohne "uneins"-Hinweis');
// 22.12.: 61 gegen 80. GEMESSEN sind die Modelle fast jeden Tag uneins, deshalb
// zeigt die Karte das Wetter EINES Modells und benennt es — kein "uneins"-Stempel
// auf halb acht Karten, aber beide Meinungen stehen im Titel.
const k6 = karte(hK, '2026-12-22');
assert.ok(/<div class="tr-k-s"[^>]*>🌧<\/div>/.test(k6), 'K: ein Symbol aus dem erstgenannten Modell');
assert.ok(!k6.includes('>uneins<'), 'K: kein "uneins"-Stempel in der Wortzeile');
assert.ok(/Modelle: Regen \//.test(k6), 'K: beide Modell-Meinungen stehen im Titel');
assert.ok(hK.includes('Symbol und Wort nach ECMWF'), 'K: die Quelle des Symbols steht offen da');
// Gradzahl: Tageshoch und Tief, zwei Zahlen wie im Bild
assert.ok(/>5°<\/span><span class="tr-k-tief">\/ 0°</.test(karte(hK,'2026-12-21')), 'K: Hoch und Tief als zwei Zahlen');

// ---------- 5) Die Fusszeile erfindet keinen Prozent-Konsens ----------
// Bei zwei Modellen kann ein Vergleich nie feiner als "einig / uneins" sein.
// Eine Zahl wie "90 % Konsens" wirkt praeziser als die Daten es je koennen.
assert.ok(!/Konsens/.test(hK), 'K: das Wort Konsens taucht nirgends auf');
assert.ok(hK.includes('Hoch einig'), 'K: einiger Tag sagt "Hoch einig"');
const k9 = karte(hK, '2026-12-25');
assert.ok(k9.includes('Hoch 6°–12°'), 'K: uneiniger Tag nennt die zwei Modellhochs (6 und 12), kein Mittelwert 9°');

// ---------- 6) Regen-Prozent: hoechster Modellwert, "bis" nur bei Uneins ----------
// TAGE[i] entspricht daily[i+4] — das Fenster beginnt bei Index 4 (Tag 5).
assert.equal(TAGE[0].prob, 22, 'prob: gleicher Modellwert bleibt 22');
assert.equal(TAGE[1].prob, 62, 'prob: hoechster Modellwert (55 und 62 -> 62)');
assert.equal(TAGE[1].probUneins, true, 'probUneins: 55 gegen 62 ist Uneins');
assert.equal(TAGE[0].probUneins, false, 'probUneins: gleicher Wert heisst einig');
assert.ok(k6.includes('bis ') && k6.includes('62%'), 'K: uneinige Wahrscheinlichkeit tritt mit "bis" auf');
assert.ok(!/18%/.test(karte(hK,'2026-12-23')), 'K: unter ' + T.PROZEPT_AB + ' % keine Prozentzahl');

// ---------- 7) Ohne code/prob-Felder baen die Karten weiter ----------
// Ein Abruf ohne die Zusatzfelder (Teilausfall, aeltere Aufrufer) darf die
// Sektion nicht zum Absturz bringen — Karten ohne Symbol und ohne Prozent.
const ohneZusatz = F.trendDays({
  time: TAGE.map(t => t.date),
  temperature_2m_max: TAGE.map(t => t.hi),
  temperature_2m_min: TAGE.map(t => t.lo)
}, null, 0, 7);
assert.equal(ohneZusatz.length, 8, 'Kern: auch ohne Modell-Spalten acht Tage');
assert.equal(ohneZusatz[0].code, null, 'Kern: ohne Wettercode kein Symbol-Wert');
assert.equal(ohneZusatz[0].prob, null, 'Kern: ohne Regenfeld keine Prozentzahl (statt 0 %)');
const hOhne = T.render('K', ctx({ tage: ohneZusatz }));
assert.equal((hOhne.match(/<div class="tr-k"/g) || []).length, 8, 'K: baut acht Karten auch ohne Zusatzfelder');
assert.ok(!/\d+%/.test(hOhne), 'K: ohne Regenfeld keine erfundene Prozentzahl');

// ---------- 8) Zu wenige Tage = keine Zeile ----------
for (const id of T.IDS) {
  assert.equal(T.render(id, ctx({ tage: TAGE.slice(0, 2) })), '', id + ': zwei Tage ergeben keine Zeile');
  assert.equal(T.render(id, ctx({ tage: [] })), '', id + ': ohne Tage keine Zeile');
  assert.equal(T.render(id, {}), '', id + ': ohne Kontext keine Zeile');
  assert.equal(T.body(id, ctx({ tage: TAGE.slice(0, 2) })), '', id + ': auch der Koerper bleibt leer');
}
// Eine unbekannte Ansicht faellt auf den Standard, nicht ins Leere
assert.ok(T.render('A', ctx()).includes('data-trv="K"'), 'alte Ansicht A faellt sichtbar auf K zurueck');

// ---------- 9) Ansicht D: Matrix unveraendert, vier Zeilen ----------
const hD = T.render('D', ctx());
assert.equal((hD.match(/class="tr-zeile"/g) || []).length, 4, 'D: vier Zeilen (Datum, Tag, Nacht, Nass)');
assert.ok(hD.includes('kühl') && hD.includes('mild'), 'D: Legende erklaert die Eis-Töne');
const SK = T.scale(TAGE);
assert.ok(T.ton(SK.hi, SK) !== T.ton(SK.lo, SK), 'D: mild ist ein anderer Ton als kuehl');
assert.ok(/rgb\(/.test(hD), 'D: die Töne kommen aus der Rampe, nicht aus einer fest textierten Farbe');

// ---------- 10) Popup ----------
const men = T.menu('K');
assert.equal((men.match(/class="trv-pick"/g) || []).length, 2, 'Popup: genau zwei Eintraege');
assert.ok(/data-trv="K"[\s\S]*?aria-checked="true"/.test(men), 'Popup: K als gewaehlt markiert');
assert.ok(/data-trv="D"/.test(men) && !/data-trv="A"/.test(men), 'Popup: D dabei, A weg');
assert.equal((men.match(/class="trv-g"/g) || []).length, 2, 'Popup: zwei Abschnitte');
assert.ok(T.ANSICHTEN.every(a => T.GRUPPEN.includes(a.grp)), 'jede Ansicht hat einen bekannten Abschnitt');
assert.ok(T.ANSICHTEN.every(a => a.name.length < 24 && a.kurz.length < 120), 'Popup-Texte bleiben kurz genug fuer eine Karte');

console.log('PASS trend');

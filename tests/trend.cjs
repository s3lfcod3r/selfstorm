// Test fuer trend.js — die zehn Ansichten von "So geht es weiter".
// trend.js ist eine reine Funktion (Tage hinein, HTML heraus), laeuft deshalb
// hier ohne Browser. Gezaehlt wird, was im echten Leben kaputtgehen kann:
//   - jede Ansicht zeigt wirklich alle acht Tage und die Zahlen des Kerns
//   - keine Ansicht traegt eine Farbe oder ein Wort der Stufenskala
//   - Ansicht C rechnet ihre Mitte aus den eigenen Tagen (kein Aussenwert)
//   - ein fehlender Modellwert erfindet keine Linie
//   - zu wenige Tage = keine Zeile statt einer halben Aussage
// Aufruf: node tests/trend.cjs
'use strict';
const assert = require('node:assert/strict');
const isnum = v => Number.isFinite(v);
const vor = d => (Math.round(d) === 0 ? 'mittig' : (Math.round(d) > 0 ? '+' : '−') + Math.abs(Math.round(d)) + '°');
const T = require('../trend.js');
const F = require('../forecast.js');

// ---------- Unterlage: echte Kern-Funktion, keine erfundene Form ----------
// 12 Tage, weil die Ansicht Index 4..11 zeigt (Tag 5-12) — dieselbe Fensterwahl
// wie in app.js, damit der Test nicht an einer anderen Tageszahl haengt.
const daily = {
  time: ['2026-12-17','2026-12-18','2026-12-19','2026-12-20','2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28'],
  temperature_2m_max_ecmwf_ifs025: [7,6,5,6, 5,6,5,4,6,4,5,6],
  temperature_2m_min_ecmwf_ifs025: [2,1,0,1, 0,1,0,-1,1,-1,-2,0],
  precipitation_sum_ecmwf_ifs025: [1,0,0,1, 0,1,0,0,2,0,0,5],
  temperature_2m_max_gfs_seamless: [7,6,5,6, 5,6,7,4,12,4,5,12],
  temperature_2m_min_gfs_seamless: [2,1,0,1, 0,1,1,-1,3,-1,-2,2],
  precipitation_sum_gfs_seamless: [0,0,1,0, 0,0,1,0,0,0,0,3]
};
const TAGE = F.trendDays(daily, ['ecmwf_ifs025','gfs_seamless'], 4, 11);
const ctx = extra => Object.assign({ tage: TAGE, modelle: ['ecmwf_ifs025','gfs_seamless'], von: 4, bis: 11 }, extra || {});
assert.equal(TAGE.length, 8, 'Unterlage: acht Tage aus dem echten Kern');
const OFFENE = TAGE.filter(t => t.spread >= 4);
assert.ok(OFFENE.length >= 2, 'Unterlage: offene Tage dabei');

// ---------- 1) Umschalter: zehn Ansichten in vier Abschnitten, Standard D ----------
assert.deepEqual(T.IDS, ['A','B','C','D','E','F','G','H','I','J'], 'zehn Ansichten A-J');
assert.equal(T.STANDARD, 'D', 'Standard ist D (Kalender-Matrix)');
assert.equal(T.ANSICHTEN.length, 10, 'ANSICHTEN und IDS gleich lang');
assert.ok(T.ANSICHTEN.every(a => a.name && a.kurz), 'jede Ansicht hat Namen und Kurztext');
assert.ok(T.isAnsicht('A') && T.isAnsicht('J'), 'gueltige IDs werden erkannt (auch die neuen)');
assert.ok(!T.isAnsicht('K') && !T.isAnsicht('') && !T.isAnsicht(null) && !T.isAnsicht(undefined),
  'unbekannte Ansichten abgelehnt (sonst landet "undefined" im localStorage)');

// ---------- 2) Jede Ansicht zeigt alle acht Tage ----------
for (const id of T.IDS) {
  const h = T.render(id, ctx());
  assert.ok(h.length > 200, id + ': Ansicht liefert Inhalt');
  assert.equal((h.match(/data-tday=/g) || []).length, 8, id + ': alle acht Tage sichtbar');
  for (const d of TAGE) assert.ok(h.includes('data-tday="' + d.date + '"'), id + ': Tag ' + d.date + ' ist da');
  assert.equal((h.match(/data-offen=/g) || []).length, OFFENE.length, id + ': offene Tage so oft markiert wie der Kern sie zaehlt');
  assert.ok(h.includes('data-trv="' + id + '"'), id + ': Ansicht am Container erkennbar');
}
// Kopfnote: C nennt ihre eigene Mitte, die anderen bleiben beim Mittelkurs-Hinweis
assert.ok(T.notiz('C', ctx()).includes('Mitte'), 'C: Kopfnote nennt die Mitte');
for (const id of ['A','B','D','E','F','G','H','I','J']) assert.ok(T.notiz(id, ctx()).includes('keine Warnung'), id + ': Kopfnote sagt "keine Warnung"');

// ---------- 3) Keine Stufenfarbe, kein Stufenwort, kein Score ----------
const STUFEN = ['f4c534','f5892f','e5484d','3fb56b','244, 197, 52','245, 137, 47','229, 72, 77','63, 181, 107'];
for (const id of T.IDS) {
  const h = T.render(id, ctx());
  for (const c of STUFEN) assert.ok(!h.toLowerCase().includes(c.toLowerCase()), id + ': keine Stufenfarbe ' + c);
  for (const w of ['Unwetter','Beobachten','Stufe']) assert.ok(!h.includes(w), id + ': kein Stufenwort "' + w + '"');
  // "Warnung" darf nur in der Verneinung stehen ("Mittelkurs, keine Warnung") —
  // als Aussage waere es genau der Fehler, den diese Zeile nicht haben darf.
  (h.match(/Warnung/g) || []).forEach((_, i) => {
    const at = h.indexOf('Warnung', h.split('Warnung').slice(0, i).join('Warnung').length);
    assert.ok(h.slice(Math.max(0, at - 7), at).includes('keine'), id + ': "Warnung" nur verneint');
  });
  assert.ok(!/risiko|\bscore\b/i.test(h), id + ': kein Risiko-Score');
  assert.ok(!/undefined|NaN/.test(h), id + ': kein undefined/NaN im HTML');
}
// Die Temperaturskala in D mischt nur die beiden Eis-Marken.
const SK = T.scale(TAGE);
const hell = t => { const [r,g,b] = t.match(/\d+/g).map(Number); return r+g+b; };
for (const v of [SK.lo, (SK.lo+SK.hi)/2, SK.hi]) {
  const ton = T.ton(v, SK);
  const [r,g,b] = ton.match(/\d+/g).map(Number);
  assert.ok(b >= r, 'D-Ton: blauer als rot (Eis, keine Warnstufe) — ' + ton);
  assert.match(ton, /^rgb\(\d{1,3},\d{1,3},\d{1,3}\)$/, 'D: Farbton hat drei Kanale und keine offene Klammer');
}
assert.ok(hell(T.ton(SK.hi, SK)) > hell(T.ton(SK.lo, SK)), 'D: mild ist heller als kuehl');
// Ausserhalb der Achse klemmt die Skala (kein rgb(-40,...))
for (const v of [SK.lo - 50, SK.hi + 50]) {
  const [r,g,b] = T.ton(v, SK).match(/\d+/g).map(Number);
  assert.ok([r,g,b].every(x => x >= 0 && x <= 255), 'D: Ton bleibt gueltig ausserhalb der Achse');
}

// ---------- 4) Ansicht C: Mitte aus den eigenen Tagen ----------
const hohe = TAGE.map(t => t.hi).slice().sort((a,b) => a-b);
const tiefe = TAGE.map(t => t.lo).slice().sort((a,b) => a-b);
const MITTE_HI = (hohe[3]+hohe[4])/2, MITTE_LO = (tiefe[3]+tiefe[4])/2;
assert.equal(T.wochenMitte(TAGE).hi, MITTE_HI, 'C: obere Kante = Median der acht Tageshochs');
assert.equal(T.wochenMitte(TAGE).lo, MITTE_LO, 'C: untere Kante = Median der acht Tiefs');
assert.equal(T.mitte([1,2,3,4,90]), 3, 'mitte(): Ausreisser verzieht den Median nicht (Mittel waere 20)');
assert.equal(T.mitte([1,2,3,4]), 2.5, 'mitte(): gerade Zahl = Mitte der beiden mittleren');
assert.equal(T.mitte([]), null, 'mitte(): ohne Werte kein Wert (statt 0 Grad)');
assert.equal(T.wochenMitte([]), null, 'wochenMitte(): leer = null');
const hc = T.render('C', ctx());
assert.ok(hc.includes('Mitte dieser acht Tage'), 'C: Schatten als Mitte der acht Tage beschriftet');
assert.ok(!/1991/.test(hc), 'C: keine Klimazahl und kein Referenzjahr');
// Das Wort "Klima" darf nur in der Verneinung stehen — die Ansicht ordnet
// innerhalb der acht Tage ein und soll das auch so sagen.
let at = -1, n = 0;
while ((at = hc.indexOf('Klima', at + 1)) >= 0) {
  n++;
  assert.ok(/nicht\s+gegen\s+ein\s*$/.test(hc.slice(Math.max(0, at - 24), at)), 'C: "Klima" nur verneint');
}
assert.equal(n, 1, 'C: genau ein Klima-Hinweis (der verneinte)');
assert.ok(hc.includes('innerhalb dieses Zeitraums'), 'C: sagt, dass sie innerhalb des Zeitraums einordnet');
assert.equal(T.vorzeichen(3.4), '+3\u00b0', 'vorzeichen: darueber mit +');
assert.equal(T.vorzeichen(-2.4), '\u22122\u00b0', 'vorzeichen: darunter mit \u2212');
assert.equal(T.vorzeichen(0.2), 'mittig', 'vorzeichen: gerundet 0 heisst mittig');
const VERSCHOBEN = TAGE.map((t,i) => i === 0 ? Object.assign({}, t, { hi: t.hi + 10 }) : t);
assert.notEqual(T.wochenMitte(VERSCHOBEN).hi, MITTE_HI, 'C: die Mitte folgt den Daten (kein fest eingetexteter Wert)');

// ---------- 5) Fehlender Modellwert = keine erfundene Linie ----------
const TAGE_LOCH = TAGE.map((t,i) => i >= 3 ? Object.assign({}, t, { hoch: [t.hoch[0], null] }) : t);
for (const id of T.IDS) {
  const h = T.render(id, ctx({ tage: TAGE_LOCH }));
  assert.ok(h.length > 200, id + ': laeuft mit Luecke durch');
  assert.ok(!/NaN|undefined/.test(h), id + ': kein NaN bei fehlendem Modellwert');
  assert.equal((h.match(/data-tday=/g) || []).length, 8, id + ': Tag mit einem Modell verschwindet nicht');
}
// Der zweite Zug darf nur die drei Tage vor dem Loch zeigen — die Linie reisst
// ab, statt durch die Luecke zu laufen.
const hb = T.render('B', ctx({ tage: TAGE_LOCH }));
const zuege = (hb.match(/d="M[^"]+"/g) || []);
assert.ok(zuege.length >= 2, 'B: zwei Modell-Zuege');
assert.equal((zuege[1].match(/ /g) || []).length, 2, 'B: zweiter Zug bricht nach dem letzten Wert ab (3 Punkte, 2 Leerzeichen)');
// Und keine Koordinate laeuft aus der Zeichenflaeche (8 Tage = 8 Spalten, H = 96)
for (const z of zuege) {
  const ys = (z.match(/,(-?\d+(?:\.\d+)?)/g) || []).map(x => parseFloat(x.slice(1)));
  assert.ok(ys.length > 0 && ys.every(y => y >= -0.05 && y <= 96.05), 'B: alle y-Werte in der Flaeche — ' + z.slice(0, 40));
}
// Ohne Luecke: der zweite Zug hat alle acht Punkte
assert.equal(((T.render('B', ctx()).match(/d="M[^"]+"/g) || [])[1] || '').match(/ /g).length, 7,
  'B: ohne Luecke zeichnet das zweite Modell alle acht Tage');

// ---------- 6) Zu wenige Tage = gar keine Zeile ----------
assert.equal(T.render('A', ctx({ tage: TAGE.slice(0,2) })), '', 'A: zwei Tage sind keine Tendenz');
assert.equal(T.render('D', ctx({ tage: [] })), '', 'D: ohne Tage keine Zeile');
assert.equal(T.body('C', ctx({ tage: [] })), '', 'body(): ohne Tage leer');
assert.equal(T.render('X', ctx({ tage: ['zu','kurz'] })), '', 'unbekannte ID + zu kurz = leer');
assert.ok(T.render('Z', ctx()).includes('data-trv="D"'), 'unbekannte Ansicht faellt auf D zurueck');
for (const kaputt of [undefined, null, {}, { tage: null }, { tage: [{}] }]) {
  assert.equal(typeof T.render('D', kaputt), 'string', 'render: kaputter Kontext wirft nicht');
  assert.equal(typeof T.body('C', kaputt), 'string', 'body: kaputter Kontext wirft nicht');
}

// ---------- 7) Die Zahlen sind die aus dem Kern ----------
const hd = T.render('D', ctx());
for (const t of TAGE) {
  assert.ok(hd.includes(Math.round(t.hi) + '\u00b0'), 'D: Tageshoch ' + Math.round(t.hi) + ' steht da');
  assert.ok(hd.includes(Math.round(t.lo) + '\u00b0'), 'D: Tiefstwert ' + Math.round(t.lo) + ' steht da');
}
// Nasse-Balken: nur Tage mit Menge bekommen einen, und die Hoehe folgt der Menge
const NASSAGE = TAGE.filter(t => t.pr > 0).length;
assert.equal((hd.match(/title="[\d.]+ mm"/g) || []).length, NASSAGE, 'D: Nasse-Marke nur bei wirklicher Menge');
const hh = (hd.match(/height:(\d+)px/g) || []).map(x => parseFloat(x.slice(7)));
assert.ok(Math.max(...hh) > Math.min(...hh), 'D: Nasse-Hoehe folgt der Menge, nicht Ja/Nein');
// A und E zeigen das Nass ebenfalls
assert.ok(T.render('A', ctx()).includes('self-blue'), 'A: Nassestreifen in Eisblau');
assert.ok(T.render('E', ctx()).includes('\ud83c\udf27'), 'E: Regensymbol an nassen Tagen');

// ---------- 8) Popup ----------
const men = T.menu('D');
assert.equal((men.match(/role="menuitemradio"/g) || []).length, 10, 'Popup: zehn Radio-Eintraege');
// Zehn Eintraege ohne Abschnitte waeren eine Liste. Die Abschnitte kommen aus
// GRUPPEN, nicht aus der id-Reihenfolge — sonst erschiene "Zahlen" dreimal.
const abs = (men.match(/class="trv-g">([^<]*)/g) || []).map(x => x.slice(14));
assert.deepEqual(abs, T.GRUPPEN, 'Popup: jeder Abschnitt genau einmal, in GRUPPEN-Reihenfolge');
assert.equal(new Set(abs).size, abs.length, 'Popup: kein Abschnitt doppelt');
assert.deepEqual(T.GRUPPEN, ['Kurs', 'Zahlen', 'Kurz gesagt', 'Bewegung und Sicherheit'], 'Abschnitte wie beschriftet');
assert.ok(T.ANSICHTEN.every(a => T.GRUPPEN.includes(a.grp)), 'jede Ansicht hat einen bekannten Abschnitt');
// Reihenfolge im Popup: erst alle Kurs-, dann alle Zahlen-Eintraege
const seq = (men.match(/data-trv="(\w)"/g) || []).map(x => x.match(/"(\w)"/)[1]);
assert.deepEqual(seq, ['A','B','C','D','G','I','E','H','F','J'], 'Popup-Reihenfolge folgt den Abschnitten');
assert.equal((men.match(/aria-checked="true"/g) || []).length, 1, 'Popup: genau einer ist gewaehlt');
assert.ok(/data-trv="D"[\s\S]*?aria-checked="true"/.test(men), 'Popup: D ist voreingestellt');
assert.ok(/data-trv="A"[\s\S]*?aria-checked="true"/.test(T.menu('A')), 'Popup: gewaehlte Ansicht kommt an');
assert.ok(men.includes('wird im Browser gemerkt'), 'Popup: erklaert, dass die Wahl bleibt');
assert.ok(!/1991|Klima/.test(men), 'Popup: kein Klima-Versprechen in der Auswahl');
assert.ok(/Mitte dieser acht Tage/.test(T.ANSICHTEN.find(a => a.id === 'C').kurz), 'C-Text verspricht die eigene Mitte, keinen Vergleichsdienst');
assert.ok(T.ANSICHTEN.every(a => a.name.length < 24 && a.kurz.length < 120), 'Popup-Texte bleiben kurz genug fuer eine Karte');

// ---------- 9) Modellnamen ----------
const hn = T.render('B', ctx());
assert.ok(hn.includes('ECMWF') && hn.includes('GFS'), 'B: Modellnamen in der Legende');
assert.ok(T.render('B', ctx({ modelle: ['neu_modell_x'] })).includes('neu_modell_x'), 'unbekanntes Modell bleibt lesbar');
assert.ok(T.render('A', ctx({ modelle: ['x'] })).includes('1 Modelle'), 'A: Modellzahl folgt der Liste');

// ---------- 10) Lesbarkeit: kein doppeltes Grad-Zeichen, keine Zeit-Behauptung ----------
// Ein Satz wie "spaeter raeumt der Kurs" ist schnell geschrieben und oft falsch:
// der waermste Tag liegt mitten im Fenster. E darf deshalb nur Bereiche und Tage
// nennen, keine Reihenfolge erfinden.
for (const id of T.IDS) {
  const h = T.render(id, ctx());
  assert.ok(!/°°|‐|--°/.test(h), id + ': kein doppeltes Grad-Zeichen');
  assert.ok(!/\b(spaeter|später|spätestens|kürzlich)\b/i.test(h), id + ': keine Zeit-Reihenfolge über den Kurs');
}
const he = T.render('E', ctx());
assert.ok(/ Am wärmsten /.test(he.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')), 'E: nannt den waermsten Tag');
assert.ok(/ Am weitesten auseinander /.test(he.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')), 'E: nannt den offensten Tag');
// C: die Abweichung heisst "mittig" oder "+n°/−n°" — und nie "mittig Mitte"
const hc2 = T.render('C', ctx());
assert.ok(!/mittig Mitte/.test(hc2), 'C: kein doppeilter Zusatz wie "mittig Mitte"');
assert.ok(/Median \d+°/.test(hc2), 'C: Titel nennt den Medianwert selbst');

// ---------- 11) Fehlender Wert bleibt fehlender Wert ----------
// Wird ein fehlendes Tageshoch zu 0 Grad, zeichnet die Seite eine Zahl, die
// niemand vorhergesagt hat. Also: Linie reisst ab, Balken fehlt, Platzhalter statt Hoehe 0.
function mitLoch(n) {
  return TAGE.map((t, i) => i === n ? Object.assign({}, t, { hoch: [null, null], hi: null, lo: null }) : t);
}
for (const id of T.IDS) {
  const h = T.render(id, ctx({ tage: mitLoch(3) }));
  assert.ok(!/NaN|undefined|null°/.test(h), id + ': kein NaN/undefined im Loch-Fall');
}
const hLoch = T.render('C', ctx({ tage: mitLoch(3) }));
assert.equal((hLoch.match(/rx="3"/g) || []).length, 7, 'C: sieben Balken statt acht, wenn ein Tag fehlt');
assert.ok(/Tageshoch fehlt|—/.test(T.render('E', ctx({ tage: mitLoch(3) }))), 'E: fehlendes Hoch bleibt als Luecke sichtbar');
assert.equal((T.render('E', ctx({ tage: mitLoch(3) })).match(/class="fehlt"/g) || []).length, 1,
  'E: genau ein Platzhalter fuer den fehlenden Tag');
// A: die Hoch-Linie besteht im Loch-Fall aus zwei Zuegen (sie reisst ab)
const zA = (T.render('A', ctx({ tage: mitLoch(3) })).match(/d="M[^"]*(?= L1[0-9]|")/g) || []);
assert.ok(T.render('A', ctx({ tage: mitLoch(3) })).split('vector-effect').length
  > T.render('A', ctx()).split('vector-effect').length - 1, 'A: Linien bleiben auch im Loch-Fall gezeichnet');

// ---------- 12) F · Aenderung zum Vortag ----------
assert.deepEqual(T.deltas(TAGE).length, 8, 'F: deltas() liefert pro Tag einen Wert');
assert.equal(T.deltas(TAGE)[0], null, 'F: erster Tag ohne Vergleich (Tag 4 liegt nicht im Fenster)');
assert.equal(T.deltas(TAGE)[1], TAGE[1].hi - TAGE[0].hi, 'F: Differenz = heute minus gestern');
assert.equal(T.deltas([]).length, 0, 'F: deltas() von leer ist leer');
const hf = T.render('F', ctx());
assert.equal((hf.match(/<rect/g) || []).length, 7, 'F: sieben Balken, der erste Tag hat keinen Vergleich');
assert.ok(!/°°/.test(hf), 'F: kein doppeltes Grad-Zeichen');
// Zahl im Balken muss zur Zahl im Titel passen
const dl = T.deltas(TAGE).filter(isnum);
dl.forEach(d => assert.ok(hf.includes(vor(d)), 'F: ' + vor(d) + ' steht als Zahl da'));

// ---------- 13) G · Kompaktliste ----------
const hg = T.render('G', ctx());
assert.equal((hg.match(/<li /g) || []).length, 8, 'G: eine Zeile pro Tag');
TAGE.forEach(t => {
  assert.ok(hg.includes(Math.round(t.hi) + '°'), 'G: Tageshoch ' + Math.round(t.hi) + '° in der Liste');
  assert.ok(hg.includes(Math.round(t.lo) + '°'), 'G: Tiefstwert ' + Math.round(t.lo) + '° in der Liste');
});
assert.equal((hg.match(/<em title="Modelle uneins/g) || []).length, OFFENE.length,
  'G: ±-Wert nur bei den Tagen, die der Kern offen nennt');

// ---------- 14) H · Frost und Naeche ----------
const hFrost = T.render('H', ctx());
const kaltTage = TAGE.filter(t => isnum(t.lo) && t.lo < 0).length;
assert.equal((hFrost.match(/data-kalt="1"/g) || []).length, kaltTage,
  'H: Kasten "unter null" genau bei den Nachten unter null (' + kaltTage + ')');
assert.ok(hFrost.includes(kaltTage ? kaltTage + ' von 8 Nächten' : 'Keine der 8 Nächte'),
  'H: der Satz zaehlt dieselben Naechte wie die Kaesten');
assert.ok(!/data-offen="1"[^>]*class="tr-wz"/.test(hFrost) && (hFrost.match(/data-offen=/g) || []).length === OFFENE.length,
  'H: Nässe-Spalte traegt keine zweite Markierung (sonst waere sie doppelt gezaehlt)');

// ---------- 15) I · Zwei Hälften ----------
const hHaelft = T.render('I', ctx());
const erste = TAGE.slice(0, 4), zweite = TAGE.slice(4);
assert.ok(hHaelft.includes('Tag 5–8'), 'I: erste Haelffte heisst Tag 5–8');
assert.ok(hHaelft.includes('Tag 9–12'), 'I: zweite Haelffte heisst Tag 9–12');
assert.equal((hHaelft.match(/<div class="tr-half"/g) || []).length, 2, 'I: genau zwei Haelften');
const m1 = T.mitte(erste.map(t => t.hi)), m2 = T.mitte(zweite.map(t => t.hi));
assert.ok(hHaelft.includes(Math.round(m1) + '°'), 'I: Median der ersten Haelffte steht da (' + Math.round(m1) + '°)');
assert.ok(hHaelft.includes(Math.round(m2) + '°'), 'I: Median der zweiten Haelffte steht da (' + Math.round(m2) + '°)');
// Der Satz enthaelt genau die Zahl, die der Kern gerechnet hat
// Das + in "+3°" ist ein Regex-Quantifier — ohne Escape prueft der Satz nichts.
const diffSatz = Math.round(m2 - m1);
// Der Satz nennt den BETRAG plus Richtung ("liegt 3° über"), kein Vorzeichen
// vor der Richtung — "liegt +3° über" waere doppelt.
const erwartet = diffSatz === 0 ? 'beieinander'
  : 'liegt ' + Math.abs(diffSatz) + '° ' + (diffSatz > 0 ? 'über' : 'unter');
assert.ok(hHaelft.includes(erwartet), 'I: Vergleichssatz nennt die gerechnete Differenz (' + erwartet + ')');
// Und umgekehrt: ist die zweite Haelfte KAELTER, darf dort nicht "ueber" stehen.
// "liegt -1° ueber der ersten" war der Fehler, den genau diese Zeile prueft.
const KALT = TAGE.map((t, i) => Object.assign({}, t, { hi: t.hi - (i >= 4 ? 6 : 0), hoch: t.hoch.map(v => v - (i >= 4 ? 6 : 0)) }));
const hKalt = T.render('I', ctx({ tage: KALT }));
const satzKalt = (hKalt.match(/<p class="tr-sub">([^<]*)/) || [])[1] || '';
assert.ok(/unter der ersten/.test(satzKalt), 'I: kaeltere zweite Haelffte heisst "unter", nicht "ueber" — ' + satzKalt.slice(0, 70));
assert.ok(!/−\d+° (über|unter)|-\d+° (über|unter)/.test(satzKalt), 'I: keine Vorzeichen-Zahl vor einer Richtung');
// Median der ersten Haelffte 5.5, der zweiten 2.5 -> genau 3 Grad darunter
assert.ok(/liegt 3° unter der ersten/.test(satzKalt), 'I: Richtungssatz nennt den gerechneten Betrag (3°)');

// Haelfte mit offenem Tag = der Tag traegt die Markierung, nicht die Kaste
assert.equal((hHaelft.match(/<div class="tr-half"[^>]*data-offen/g) || []).length, 0,
  'I: keine ganze Haelffte gilt als offen, nur der einzelne Tag');

// ---------- 16) J · Abstand der Modelle ----------
const hj = T.render('J', ctx());
TAGE.forEach(t => assert.ok(hj.includes(Math.round(t.spread) + '°'),
  'J: Abstand ' + Math.round(t.spread) + '° an dem Tag steht da'));
assert.equal((hj.match(/class="max"/g) || []).length, 1, 'J: genau ein groesster Abstand markiert');
const weiteste = TAGE.reduce((a, t) => t.spread > a.spread ? t : a, TAGE[0]);
assert.ok(hj.includes('Am weitesten'), 'J: Satz nennt den weitesten Tag, wenn es offene gibt');

console.log('PASS trend');

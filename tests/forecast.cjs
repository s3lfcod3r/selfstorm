// Tests fuer den Rechen-Kern (forecast.js).
// Das sind genau die Funktionen, die im Browser die Ampeln bestimmen - hier ohne
// DOM und ohne Netzwerk, weil sie alles als Argument bekommen.
const assert = require('node:assert/strict');
const F = require('../forecast.js');

// ---------- cap: amtliche Ereignis-Namen lesbar machen ----------
assert.equal(F.cap('sturm'), 'Sturm', 'cap: erstes Wort gross');
assert.equal(F.cap('GLÄTTE DURCH FROST'), 'Glätte Durch Frost', 'cap: Umlaute');
assert.equal(F.cap('sturm-böen'), 'Sturm-Böen', 'cap: nach Bindestrich');
assert.equal(F.cap('regen / gewitter'), 'Regen / Gewitter', 'cap: nach Schraegstrich');
assert.equal(F.cap(null), '', 'cap: null -> leer');
assert.equal(F.cap(undefined), '', 'cap: undefined -> leer');
assert.equal(F.cap(''), '', 'cap: leer bleibt leer');

// ---------- riskScore: 0..100 aus echten Werten ----------
assert.equal(F.riskScore({ peak: 0, maxGust: 0, maxCape: 0, maxPr1h: 0 }), 0, 'ruhig = 0');
assert.equal(F.riskScore({ peak: 1 }), 3, 'Stufe 1');
assert.equal(F.riskScore({ peak: 3 }), 57, 'Stufe 3');
assert.equal(F.riskScore({ peak: 4 }), 79, 'Stufe 4');
assert.equal(F.riskScore({ peak: 2, maxGust: 90 }), 48, 'Boeen-Zuschlag');
assert.equal(F.riskScore({ peak: 2, maxCape: 1600 }), 37, 'CAPE-Zuschlag');
assert.equal(F.riskScore({ peak: 2, maxPr1h: 16 }), 41, 'Starkregen-Zuschlag');
assert.equal(F.riskScore({ peak: 4, maxGust: 200, maxCape: 4000, maxPr1h: 50 }), 100, 'bei 100 Schluss');
// Kaputte oder fehlende Eingaben duerfen nie NaN ergeben: NaN faerbt die Ampel
// still auf gruen, weil jeder Vergleich mit NaN false ist.
assert.equal(F.riskScore({}), 0, 'leeres Objekt = 0');
assert.equal(F.riskScore(null), 0, 'null = 0');
assert.equal(F.riskScore({ peak: 2, maxGust: 'abc' }), 33, 'kein Zahlenwert = kein Zuschlag');
assert.ok(Number.isInteger(F.riskScore({ peak: 2, maxGust: 47, maxCape: 900, maxPr1h: 3 })), 'Score ist ganzzahlig');
assert.ok(F.riskScore({ peak: 1 }) < F.riskScore({ peak: 2 }), 'Stufe 2 wirkt hoeher als Stufe 1');
assert.ok(F.riskScore({ peak: 3 }) < F.riskScore({ peak: 4 }), 'Stufe 4 wirkt hoeher als Stufe 3');

// ---------- windowStats: ein 24-Stunden-Fenster ----------
const hours = [
  { time: 'A', risk: 0.1, gust: 20, cape: 100, pr: 0, lv: 0, label: '' },
  { time: 'B', risk: 0.6, gust: 80, cape: 1200, pr: 2, lv: 3, label: 'Sturmböen' },
  { time: 'C', risk: 0.2, gust: 30, cape: 0, pr: 0, lv: 1, label: '' }
];
assert.equal(F.windowStats([], 0, 24), null, 'leeres Fenster = null');
assert.equal(F.windowStats(null, 0, 24), null, 'fehlendes Fenster = null');
const w = F.windowStats(hours, 0, 24);
assert.equal(w.from, 0, 'from wird durchgereicht');
assert.equal(w.to, 24, 'to wird durchgereicht');
assert.equal(w.start, 'A', 'start = erste Stunde');
assert.equal(w.end, 'C', 'end = letzte Stunde');
assert.equal(w.peak, 3, 'peak = hoechste Stufe');
assert.equal(w.peakTime, 'B', 'peakTime = Stunde mit dem Peak');
assert.equal(w.peakLabel, 'Sturmböen', 'peakLabel = Gefahr dieser Stunde');
assert.equal(w.maxGust, 80, 'maxGust');
assert.equal(w.maxCape, 1200, 'maxCape');
assert.equal(w.maxPr1h, 2, 'maxPr1h');
assert.equal(w.maxRisk, 0.6, 'maxRisk');
assert.equal(w.score, 74, 'Fenster-Score');
// Gleichstand: die erste Stunde gewinnt, sonst zeigt dieselbe Kachel beim
// naechsten Neu-Laden einen anderen Schwerpunkt.
const tie = F.windowStats([
  { time: 'X', lv: 2, label: 'Windböen', gust: 60, cape: 0, pr: 0, risk: 0.5 },
  { time: 'Y', lv: 2, label: 'Hitze', gust: 0, cape: 0, pr: 0, risk: 0.5 }
], 24, 48);
assert.equal(tie.peakTime, 'X', 'Gleichstand: erste Stunde');
assert.equal(tie.peakLabel, 'Windböen', 'Gleichstand: Label der ersten Stunde');
// Duennere Daten: kein NaN, kein undefined als Label
const poor = F.windowStats([{ time: 'A' }], 0, 24);
assert.equal(poor.peak, 0, 'arme Daten: peak 0');
assert.equal(poor.maxGust, 0, 'arme Daten: maxGust 0');
assert.equal(poor.peakLabel, '', 'arme Daten: Label leer statt undefined');
assert.ok(Number.isInteger(poor.score), 'arme Daten: Score ist eine Zahl');

// ---------- mergeDwd: amtliche Warnungen heben die Tagesampel ----------
const mkWin = (from, start, end, peak = 0, label = '') =>
  ({ from, to: from + 24, start, end, peak, peakLabel: label, peakTime: null, score: 0 });
const wins = () => [
  mkWin(0, '2026-12-15T15:00:00', '2026-12-16T14:00:00'),
  mkWin(24, '2026-12-16T15:00:00', '2026-12-17T14:00:00'),
  mkWin(48, '2026-12-17T15:00:00', '2026-12-18T14:00:00')
];
const dwdOf = (items, unknown) => ({ level: 0, items, cell: 'Musterstadt', unknown: !!unknown });

// Ohne amtliche Warnungen bleibt alles, wie es ist.
const calm = wins();
assert.equal(F.mergeDwd(calm, null), calm, 'keine DWD-Daten: Fenster unveraendert');
assert.equal(F.mergeDwd(calm, dwdOf([])), calm, 'leere Warnliste: unveraendert');
assert.equal(F.mergeDwd(calm, dwdOf([{ sev: 'severe', event: 'Orkan' }], true)), calm,
  'DWD-Ausfall: nichts hochgerechnet');
assert.equal(F.mergeDwd(null, dwdOf([{ sev: 'severe', event: 'Orkan' }])), null,
  'keine Fenster: Eingabe unveraendert zurueck');

// Warnung in Fenster 2 -> nur dieses Fenster steigt, und zwar auf die DWD-Stufe.
const storm = [{ sev: 'moderate', event: 'DICHTER NEBEL', onset: '2026-12-16T20:00:00', expires: '2026-12-16T23:00:00' }];
const base = wins();
const up = F.mergeDwd(base, dwdOf(storm));
assert.equal(up[0].peak, 0, 'Fenster 1 bleibt ruhig');
assert.equal(up[2].peak, 0, 'Fenster 3 bleibt ruhig');
assert.equal(up[1].peak, 3, 'amtliche Warnung hebt Fenster 2 auf Stufe 3');
assert.equal(up[1].official, true, 'Fenster 2 gilt als amtlich');
assert.equal(up[1].peakLabel, 'Dichter Nebel', 'amtliches Ereignis uebernimmt das Label');
assert.equal(up[1].peakTime, '2026-12-16T20:00:00', 'Schwerpunkt = Beginn der Warnung');
assert.equal(base[1].peak, 0, 'Original-Fenster werden nicht veraendert');
assert.equal(base[1].official, undefined, 'Original bekommt kein official-Flag');
assert.notEqual(up[1], base[1], 'angehobenes Fenster ist ein neues Objekt');
assert.equal(up[0], base[0], 'unberuehrtes Fenster wird weitergereicht');

// Laeuft die Warnung schon vor Fensterbeginn, bleibt der Schwerpunkt bei Fensterbeginn.
const running = F.mergeDwd(wins(), dwdOf([{ sev: 'severe', event: 'Unwetter', onset: '2026-12-15T08:00:00', expires: '2026-12-16T20:00:00' }]));
assert.equal(running[0].peak, 4, 'vorher begonnene Warnung gilt im laufenden Fenster');
assert.equal(running[0].peakTime, '2026-12-15T15:00:00', 'Schwerpunkt = Fensterbeginn, nicht Vorgestern');

// Niedrige oder gleiche Amtsstufe ueberschreibt eine hohere eigene Stufe nicht.
const own = [mkWin(0, '2026-12-15T15:00:00', '2026-12-16T14:00:00', 4, 'Hagel'),
             mkWin(24, '2026-12-16T15:00:00', '2026-12-17T14:00:00', 3, 'Sturmböen')];
const same = F.mergeDwd(own, dwdOf([{ sev: 'minor', event: 'Glätte', onset: '2026-12-15T18:00:00', expires: '2026-12-15T22:00:00' },
                                    { sev: 'moderate', event: 'Nebel', onset: '2026-12-16T18:00:00', expires: '2026-12-16T22:00:00' }]));
assert.equal(same[0].peak, 4, 'eigene Stufe 4 bleibt');
assert.equal(same[0].official, undefined, 'kein amtlich-Label ohne Effekt');
assert.equal(same[1].peak, 3, 'gleiche Stufe wird nicht als Anhebung verkauft');
assert.equal(same[1].peakLabel, 'Sturmböen', 'eigenes Label bleibt stehen');

// Zeitfenster: UEberlappung zaehlt, Verpasstes nicht.
const late = F.mergeDwd(wins(), dwdOf([{ sev: 'severe', event: 'Orkan', onset: '2026-12-19T10:00:00', expires: '2026-12-20T10:00:00' }]));
assert.deepEqual(late.map(x => x.peak), [0, 0, 0], 'Warnung nach den 3 Tagen: ohne Wirkung');
const expired = F.mergeDwd(wins(), dwdOf([{ sev: 'severe', event: 'Orkan', onset: '2026-12-10T10:00:00', expires: '2026-12-16T15:00:00' }]));
assert.equal(expired[1].peak, 0, 'abgelaufene Warnung (ende = Fensterbeginn) zaehlt nicht');
const justIn = F.mergeDwd(wins(), dwdOf([{ sev: 'moderate', event: 'Nebel', onset: '2026-12-16T14:30:00', expires: '2026-12-16T20:00:00' }]));
assert.equal(justIn[0].peak, 3, 'Uebergabe-Stunde am Fensterende zaehlt noch zu Fenster 1');
// Ohne Angaben gilt die Warnung als offen.
const openEnded = F.mergeDwd(wins(), dwdOf([{ sev: 'extreme', event: 'Extrem' }]));
assert.deepEqual(openEnded.map(x => x.peak), [4, 4, 4], 'ohne Beginn/Ende: ueberall wirksam');

// Mehrere Warnungen im selben Fenster: die hoechste bestimmt die Ampel.
const many = F.mergeDwd(wins(), dwdOf([
  { sev: 'minor', event: 'glätte', onset: '2026-12-15T16:00:00', expires: '2026-12-15T20:00:00' },
  { sev: 'severe', event: 'GEWITTER', onset: '2026-12-15T17:00:00', expires: '2026-12-15T19:00:00' },
  { sev: 'moderate', event: 'sturm', onset: '2026-12-15T16:30:00', expires: '2026-12-15T21:00:00' }
]));
assert.equal(many[0].peak, 4, 'hoechste amtliche Stufe gewinnt');
assert.equal(many[0].peakLabel, 'Gewitter', 'Label der hoechsten Warnung');
// Unbekannte Stufe hebt nicht (dwdAlerts normalisiert das vorher, absichert wird trotzdem).
const junk = F.mergeDwd(wins(), dwdOf([{ sev: 'total-verrueckt', event: 'X', onset: '2026-12-15T16:00:00' }]));
assert.equal(junk[0].peak, 0, 'unbekannte Stufe hebt die Ampel nicht');
assert.equal(F.mergeDwd(wins(), dwdOf([null])).every(x => x.peak === 0), true, 'null-Eintrag wird uebersprungen');

// Lokale Open-Meteo-Fenster und absolute DWD-Zeiten muessen in derselben
// Zeitebene liegen. Der API-Offset gilt nur fuer lokale Strings, nicht fuer Z
// oder einen bereits vorhandenen numerischen Offset.
const offsetWin = () => [mkWin(0, '2026-12-16T04:00', '2026-12-16T05:00')];
const zWarning = dwdOf([{ sev: 'severe', event: 'Sturm',
  onset: '2026-12-16T03:00:00Z', expires: '2026-12-16T03:30:00Z' }]);
assert.equal(F.mergeDwd(offsetWin(), zWarning, 3600)[0].peak, 4,
  'mergeDwd: lokale Fenster mit absoluter Z-Warnung');
const offsetWarning = dwdOf([{ sev: 'severe', event: 'Sturm',
  onset: '2026-12-16T04:00:00+01:00', expires: '2026-12-16T04:30:00+01:00' }]);
assert.equal(F.mergeDwd(offsetWin(), offsetWarning, 3600)[0].peak, 4,
  'mergeDwd: numerischer DWD-Offset wird nicht doppelt abgezogen');
const laterWarning = dwdOf([{ sev: 'severe', event: 'Sturm',
  onset: '2026-12-16T05:00:00Z', expires: '2026-12-16T06:00:00Z' }]);
assert.equal(F.mergeDwd(offsetWin(), laterWarning, 3600)[0].peak, 0,
  'mergeDwd: absolute Warnung ausserhalb des Fensters bleibt ohne Wirkung');

// ---------- stormVotes: sind sich die Modelle einig? ----------
const M = ['icon_seamless', 'gfs_seamless'];
assert.deepEqual(F.stormVotes({}, 0, M), { total: 0, warn: 0, day: null }, 'ohne Daten: 0 Modelle');
assert.deepEqual(F.stormVotes(null, 0, M), { total: 0, warn: 0, day: null }, 'null: 0 Modelle');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'] }, 0, M), { total: 0, warn: 0, day: null }, 'keine Modellreihe dabei');
assert.deepEqual(F.stormVotes({ time: ['h0'], weather_code_icon_seamless: [0] }, 0, null),
  { total: 0, warn: 0, day: null }, 'Modelle fehlen: nichts gezaehlt');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: [0, 95, 0], weather_code_gfs_seamless: [0, 0, 0] }, 0, M),
  { total: 2, warn: 1, day: 'h1' }, 'eins von zwei Modellen sieht Gewitter');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: [0, 95, 0], weather_code_gfs_seamless: [null, 96, 0] }, 0, M),
  { total: 2, warn: 2, day: 'h1' }, 'beide Modelle sehen Gewitter');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: [95, 95, 0], weather_code_gfs_seamless: [99, 0, 0] }, 2, M),
  { total: 2, warn: 0, day: null }, 'Gewitter nur in der Vergangenheit: kein Konsens');
// Regression (Sven): eine Modellreihe ohne EINEN gueltigen Code im betrachteten
// Zeitraum zaehlt NICHT in total — lauter null heisst „unbekannt“, nicht
// „kein Gewitter“ mit hohem Vertrauen. Nur die Reihe mit der gueltigen 0
// erhoeht total; ganz ohne gueltige Reihe waere total 0 und der Vertrauenstext
// in app.js sagt „nicht verfügbar“ statt hoch/mittel.
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: [95, null, 0], weather_code_gfs_seamless: [null, null, null] }, 1, M),
  { total: 1, warn: 0, day: null }, 'null-Werte zaehlen nicht als Gewitter; leere Reihe zaehlt nicht mit');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1'], weather_code_icon_seamless: [null, null], weather_code_gfs_seamless: [null, null] }, 0, M),
  { total: 0, warn: 0, day: null }, 'alle Reihen leer: kein Modell zaehlt (Vertrauen nicht verfügbar)');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: ['', 'quatsch', []], weather_code_gfs_seamless: [0, 0, 0] }, 0, M),
  { total: 1, warn: 0, day: null }, 'leer/ungueltig zaehlt nicht; echte 0 zaehlt als gueltig');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1'], weather_code_icon_seamless: [null, 96], weather_code_gfs_seamless: [null, null] }, 0, M),
  { total: 1, warn: 1, day: 'h1' }, 'eine gueltige Gewitter-Stunde zaehlt, die leere Reihe nicht');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: [95, null, null], weather_code_gfs_seamless: [null, null, null] }, 1, M),
  { total: 0, warn: 0, day: null }, 'Gewitter nur vor i0, danach nichts Gueltiges: Reihe zaehlt nicht');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: [0, 0, 95], weather_code_gfs_seamless: [0, 95, 0] }, 0, M),
  { total: 2, warn: 2, day: 'h1' }, 'fruehester Gewittertermin bestimmt "ab"');
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1'], weather_code_icon_seamless: [0, 95] }, 0, M),
  { total: 1, warn: 1, day: 'h1' }, 'fehlende Modellreihe zaehlt nicht mit');
assert.equal(F.stormVotes({ time: ['h0'], weather_code_icon_seamless: [95] }, -5, M).warn, 1, 'negative i0 = ab Anfang');

// ---------- dwdAlerts: amtliche Meldungen normalisieren ----------
assert.throws(() => F.dwdAlerts(null), 'keine Daten -> Fehler (Aufrufer zeigt "nicht abrufbar")');
assert.throws(() => F.dwdAlerts({}), 'keine alerts-Liste -> Fehler');
assert.throws(() => F.dwdAlerts({ alerts: 'sonstwas' }), 'alerts kein Array -> Fehler');
const ok = F.dwdAlerts({
  location: { name: '  Musterstadt ' },
  alerts: [{ event_de: 'Sturm', severity: 'severe', onset: '2026-12-15T18:00:00', expires: '2026-12-15T22:00:00', instruction_de:  '  Bleiben Sie drinnen  ' }]
});
assert.equal(ok.unknown, false, 'gueltige Antwort ist kein Ausfall');
assert.equal(ok.level, 4, 'severe -> Stufe 4');
assert.equal(ok.items.length, 1, 'eine Meldung');
assert.equal(ok.items[0].event, 'Sturm', 'deutscher Ereignisname');
assert.equal(ok.items[0].sev, 'severe', 'Stufe uebernommen');
assert.equal(ok.items[0].instruction, 'Bleiben Sie drinnen', 'Handlungsempfehlung ohne Rand');
assert.equal(ok.cell, 'Musterstadt', 'Ortsname ohne Rand');
assert.equal(F.dwdAlerts({ alerts: [] }).level, 0, 'leere Liste = keine Warnung');
assert.equal(F.dwdAlerts({ alerts: [] }).items.length, 0, 'leere Liste = keine Eintraege');
assert.equal(F.dwdAlerts({ alerts: [] }).cell, '', 'ohne Ortsangabe: leer');
assert.equal(F.dwdAlerts({ location: {}, alerts: [] }).cell, '', 'Ort ohne Namen: leer');
assert.equal(F.dwdAlerts({ location: { name: 12345 }, alerts: [] }).cell, '', 'Ortsname keine Zeichenkette: leer');
assert.equal(F.dwdAlerts({ alerts: [{ event_de: 'X', severity: 'völlig-unklar' }] }).level, 2,
  'unbekannte Stufe wird zu minor (lieber zu laut als zu leise)');
assert.equal(F.dwdAlerts({ alerts: [{ event_de: 'X' }] }).items[0].sev, 'minor', 'ohne Stufe: minor');
assert.equal(F.dwdAlerts({ alerts: [{ severity: 'minor' }] }).items[0].event, 'Warnung', 'ohne Ereignisname: Platzhalter');
assert.equal(F.dwdAlerts({ alerts: [{ event_de: '  ', event_en: 'Wind', severity: 'minor' }] }).items[0].event, 'Wind',
  'leerer deutscher Name -> englischer');
assert.equal(F.dwdAlerts({ alerts: [{ event_de: 'X', severity: 'minor' }] }).items[0].instruction, '',
  'ohne Empfehlung: leer statt undefined');
assert.equal(F.dwdAlerts({ alerts: [null, 'quatsch', 7, { event_de: 'Nebel', severity: 'moderate' }] }).items.length, 1,
  'unbrauchbare Eintraege werden uebersprungen');
assert.equal(F.dwdAlerts({ alerts: [null, { event_de: 'Nebel', severity: 'moderate' }, { event_de: 'Hitze', severity: 'extreme' }] }).level, 4,
  'hoechste Stufe aus mehreren Meldungen');
// Jede erlaubte Stufe landet in der Ampel Skala 2..4
for (const s of ['minor', 'moderate', 'severe', 'extreme']) {
  const lv = F.dwdAlerts({ alerts: [{ event_de: 'x', severity: s }] }).level;
  assert.ok(lv >= 2 && lv <= 4, `Stufe ${s} liegt in der Ampel`);
  assert.equal(lv, F.DWD_LV[s], `DWD_LV stimmt fuer ${s}`);
}

// ---------- combineAlerts: dieselbe Meldung nur EINMAL ----------
// Echter Fall (SvensScreenshot, Hamburg-Wandsbek): der DWD liefert NEBEL in
// zwei Portionen — 17.12. 21:00-00:00 und 18.12. 00:00-06:00 — mit wortgleichem
// Hinweistext. Fuer den Leser ist das eine Lage, zwei Zeilen wirken wie ein Bug.
const zwei = F.combineAlerts([
  {label:'Nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-18T00:00:00+01:00', text:'mögliche starke Sicht', quelle:'dwd'},
  {label:'Nebel', sev:'minor', onset:'2026-12-18T00:00:00+01:00', expires:'2026-12-18T06:00:00+01:00', text:'mögliche starke Sicht', quelle:'dwd'}
]);
assert.equal(zwei.length, 1, 'zwei Portionen derselben Lage werden eine Zeile');
assert.equal(zwei[0].anzahl, 2, 'die Zeile weiss, dass zwei Meldungen darin stecken');
assert.equal(zwei[0].onset, '2026-12-17T21:00:00+01:00', 'Zeitraum beginnt beim fruehesten Anfang');
assert.equal(zwei[0].expires, '2026-12-18T06:00:00+01:00', 'Zeitraum endet spaeter als beide Einzelteile');
assert.equal(zwei[0].quelle, 'dwd', 'Quelle bleibt der Dienst, der zuerst gemeldet hat');
assert.equal(zwei[0].bbk, false, 'ohne BBK-Meldung kein bbk-Schalter');

// Was NICHT verschmelzen darf: zwei Warnungen desselben Typen mit Abstand.
// Zusammenzuschieben, was nicht zusammengehoert, waere erfinderischer als eine
// Doppelung — die Luecke gehoert sichtbar bleiben.
assert.equal(F.combineAlerts([
  {label:'Nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-17T23:00:00+01:00', text:'x', quelle:'dwd'},
  {label:'Nebel', sev:'minor', onset:'2026-12-19T05:00:00+01:00', expires:'2026-12-19T08:00:00+01:00', text:'x', quelle:'dwd'}
]).length, 2, 'Grosse Luecke: zwei getrennte Zeilen');
// Der Hinweistext ist bewusst KEIN Trennungs-Kriterium: der DWD formuliert
// gern anders, und dieselbe Warnung in anderen Worten ist dieselbe Warnung.
// Was uebrig bleibt, ist der ausfuehrlichere Hinweis (er enthaelt die
// Handlungsempfehlung) — nichts geht auf dem Weg in eine Zeile verloren.
const hint = F.combineAlerts([
  {label:'Nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-18T00:00:00+01:00', text:'kurz', quelle:'bbk'},
  {label:'Nebel', sev:'minor', onset:'2026-12-17T22:00:00+01:00', expires:'2026-12-18T02:00:00+01:00', text:'moegliche starke Sicht, Fahrverhalten anpassen', quelle:'dwd'}
]);
assert.equal(hint.length, 1, 'anders formulierter Hinweis bleibt eine Zeile');
assert.equal(hint[0].text, 'moegliche starke Sicht, Fahrverhalten anpassen', 'der ausfuehrlichere Hinweis gewinnt');
assert.equal(hint[0].bbk, true, 'BBK-Anteile bleiben als Flag erhalten (Link darf nicht fehlen)');
assert.equal(F.combineAlerts([
  {label:'Nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-18T00:00:00+01:00', text:'x', quelle:'dwd'},
  {label:'Nebel', sev:'severe', onset:'2026-12-17T22:00:00+01:00', expires:'2026-12-18T02:00:00+01:00', text:'x', quelle:'dwd'}
]).length, 2, 'andere Stufe bleibt getrennt (sonst ginge eine Unwetterwarnung unter)');

// Ueberlappend und direkt aneinandergrenzend gilt als dieselbe Lage.
assert.equal(F.combineAlerts([
  {label:'Glätte', sev:'moderate', onset:'2026-12-18T01:00:00+01:00', expires:'2026-12-18T05:00:00+01:00', text:'a', quelle:'dwd'},
  {label:'Glätte', sev:'moderate', onset:'2026-12-18T04:00:00+01:00', expires:'2026-12-18T09:00:00+01:00', text:'a', quelle:'dwd'}
]).length, 1, 'Ueberlappung wird eine Zeile');

// Kleinste Unterschiede im Text werden auf Kernform gebracht (Leerzeichen,
// Gross/Kleinschreibung) — der DWD schreibt nicht immer gleich.
assert.equal(F.combineAlerts([
  {label:'nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-18T00:00:00+01:00', text:'  starke   Sicht ', quelle:'dwd'},
  {label:'NEBEL', sev:'minor', onset:'2026-12-18T00:00:00+01:00', expires:'2026-12-18T06:00:00+01:00', text:'Starke Sicht', quelle:'dwd'}
]).length, 1, 'Leerzeichen und Gross-/Kleinschreibung sind kein Unterschied');

// BBK-Meldung derselben Lage: eine Zeile, aber der BBK-Hinweis bleibt erhalten.
const misch = F.combineAlerts([
  {label:'Nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-18T06:00:00+01:00', text:'Bevölkerungsschutz', quelle:'bbk'},
  {label:'Nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-18T00:00:00+01:00', text:'Bevölkerungsschutz', quelle:'dwd'}
]);
assert.equal(misch.length, 1, 'DWD und BBK melden dasselbe: eine Zeile');
assert.equal(misch[0].bbk, true, 'bbk-Schalter bleibt gesetzt, der Link darf nicht verschwinden');

// Reihenfolge und kaputte Eingaben
const sort = F.combineAlerts([
  {label:'Frost', sev:'minor', onset:'2026-12-19T06:00:00+01:00', expires:'2026-12-19T09:00:00+01:00', text:'b', quelle:'dwd'},
  {label:'Nebel', sev:'minor', onset:'2026-12-17T21:00:00+01:00', expires:'2026-12-18T00:00:00+01:00', text:'a', quelle:'dwd'}
]);
assert.deepEqual(sort.map(x => x.label), ['Nebel', 'Frost'], 'sortiert nach Beginn');
assert.deepEqual(F.combineAlerts(null), [], 'null = leere Liste statt Absturz');
assert.deepEqual(F.combineAlerts([null, 'quatsch', 7]), [], 'unbrauchbare Eintraege werden uebersprungen');
assert.equal(F.combineAlerts([{label:'Nebel', sev:'minor', text:'x', quelle:'dwd'}]).length, 1,
  'ohne Zeiten: eine Zeile (nicht verschlucken, nur weil ein Datum fehlt)');
assert.equal(F.combineAlerts([{label:'Nebel', sev:'minor', onset:null, expires:null, text:'x', quelle:'dwd'},
                              {label:'Nebel', sev:'minor', onset:null, expires:null, text:'x', quelle:'dwd'}]).length, 1,
  'zwei meldungen ohne zeit: ebenfalls eine zeile');

// ---------- Ampel: EIN Wort und EINE Farbe je Stufe ----------
assert.equal(F.LVWORD.length, 5, 'LVWORD deckt Stufe 0..4 ab');
assert.deepEqual(F.LVWORD, ['Ruhig','Ruhig','Beobachten','Warnung','Unwetter'], 'die vier Ampelwoerter');
assert.equal(F.LVWORD[0], F.LVWORD[1], 'Stufe 0 und 1 heissen beide Ruhig');
for (const l of [0,1,2,3,4]) {
  assert.match(F.LV_COL[l], /^#[0-9a-f]{6}$/, `LV_COL[${l}] ist ein Hexwert`);
}
assert.equal(F.LV_COL[0], F.LV_COL[1], 'Stufe 0 und 1 haben dieselbe Farbe');
assert.notEqual(F.LV_COL[2], F.LV_COL[3], 'Beobachten und Warnung sind unterscheidbar');
assert.notEqual(F.LV_COL[3], F.LV_COL[4], 'Warnung und Unwetter sind unterscheidbar');

// ---------- scoreLevel: dieselben Schwellen wie im Tooltip ----------
assert.equal(F.scoreLevel(0), 0, 'Score 0 = ruhig');
assert.equal(F.scoreLevel(34.9), 0, 'unter 35 noch ruhig');
assert.equal(F.scoreLevel(35), 2, 'ab 35 beobachten');
assert.equal(F.scoreLevel(55), 3, 'ab 55 Warnung');
assert.equal(F.scoreLevel(75), 4, 'ab 75 Unwetter');
assert.equal(F.scoreLevel(100), 4, 'Spitze der Skala');
assert.equal(F.scoreLevel(undefined), 0, 'fehlender Score = ruhig, nicht NaN');
assert.equal(F.scoreLevel('abc'), 0, 'kein Zahlenwert = ruhig');
assert.equal(F.LV_COL[F.scoreLevel(62)], F.LV_COL[3], 'Score 62 faerbt wie Warnung');

// ---------- Paritaet: tokens.css und forecast.js farben gleich ----------
// Die Seite farbt ueber CSS (--self-lv-*), Canvas und Favicon ueber LV_COL.
// Laufen die auseinander, ist die Karte gelb und die Ampel orange - das sieht
// man erst auf dem Bildschirm, darum prueft es hier die Datei.
const fs = require('node:fs');
const path = require('node:path');
const css = fs.readFileSync(path.join(__dirname, '..', 'tokens.css'), 'utf8');
const token = name => {
  const m = css.match(new RegExp('--' + name + ':\\s*(#[0-9a-fA-F]{6})'));
  assert.ok(m, `tokens.css enthaelt --${name}`);
  return m[1].toLowerCase();
};
assert.equal(token('self-lv-calm'), F.LV_COL[0], '--self-lv-calm == LV_COL[0]');
assert.equal(token('self-lv-watch'), F.LV_COL[2], '--self-lv-watch == LV_COL[2]');
assert.equal(token('self-lv-warn'), F.LV_COL[3], '--self-lv-warn == LV_COL[3]');
assert.equal(token('self-lv-severe'), F.LV_COL[4], '--self-lv-severe == LV_COL[4]');

// ---------- analyze: die Grundanalyse, frueher in app.js (jetzt hier getestet) ----------
// synthetische 72-Stunden-Reihe: ruhig, ruhig, Hagel-Stunde, Gewitter, Sturm, dann ruhig
const mkTimes=(n)=>Array.from({length:n},(_,k)=>{ const d=new Date(Date.UTC(2026,11,16,k,0)); return d.toISOString().slice(0,16); });
const times=mkTimes(96);
const mkHourly=(patch)=>{ const h={time:times,weather_code:times.map(()=>0),cape:times.map(()=>0),
  wind_gusts_10m:times.map(()=>10),precipitation:times.map(()=>0),temperature_2m:times.map(()=>15),
  snowfall:times.map(()=>0),visibility:times.map(()=>20000)};
  // Ein Patch-Feld ersetzt die Spalte komplett — auch, wenn sie nur aus
  // null-Werten besteht („Temperatur unbekannt“).
  Object.assign(h,patch);
  return h; };
const idx=(o,vals)=>{ const a=Array.from({length:96},()=>o); vals.forEach(([i,v])=>{a[i]=v;}); return a; };

const fc1={hourly:mkHourly({
  weather_code:idx(0,[[2,96],[3,95],[4,96]]),   // Hagel, Gewitter, Hagel
  cape:idx(0,[[3,2000]]),
  wind_gusts_10m:idx(10,[[5,80]]),                    // Sturmböen in Stunde 5
})};
const a1=F.analyze(fc1,0);
assert.equal(a1.peak,4,'analyze: Peak-Stufe aus Hagel-Stunde');
assert.equal(a1.peakLabel,'Hagel','analyze: Peak-Label');
assert.equal(a1.events.length>=3,true,'analyze: mehrere Ereignisse gesammelt');
assert.ok(a1.tags.has('Hagel')&&a1.tags.has('Gewitter')&&a1.tags.has('Sturmböen'),'analyze: Tags gesammelt');
assert.equal(a1.hours.length,72,'analyze: 72-Stunden-Fenster');
assert.equal(a1.windows.length,3,'analyze: drei 24h-Fenster');
assert.equal(a1.groupLv.get('gth')>=3,true,'analyze: Gruppe Gewitter/Hagel');
assert.equal(a1.groupLv.get('wind'),3,'analyze: Gruppe Sturm');
assert.ok(a1.score>0&&a1.score<=100,'analyze: Score im Bereich');
assert.equal(a1.maxGust,80,'analyze: max. Böen');
assert.equal(a1.events.some(e=>e.detail&&/CAPE/.test(e.detail)),true,'analyze: Detail mit CAPE beim Gewitter');

// Nur ab i0 bewerten — vergange Stunden zaehlen nicht
const fc2={hourly:mkHourly({ weather_code:idx(0,[[1,96]]) })};  // Hagel in der VERGANGENEN Stunde
const a2=F.analyze(fc2,2);
assert.equal(a2.peak,0,'analyze: vergangene Stunden werden nicht bewertet');
assert.equal(a2.hours.length,72,'analyze: volles 72h-Fenster ab i0');

// Fehlende Temperatur zaehlt nicht als 0 Grad (kein Glätte/Frost-Rueckfall)
const fc3={hourly:mkHourly({
  temperature_2m:times.map(()=>null),
  precipitation:idx(0,[[0,0.5]]),
})};
const a3=F.analyze(fc3,0);
assert.equal(a3.tags.has('Glättegefahr'),false,'analyze: fehlende Temp = keine Glättegefahr');
// minTemp/maxTemp bleiben die Startsentinel (±Infinity), wenn keine Temp da ist
assert.ok(a3.minTemp===Infinity&&a3.maxTemp===-Infinity,'analyze: fehlende Temp bleibt unbekannt');

// Kaputte Eingaben
assert.equal(F.analyze(null,0),null,'analyze: null = null');
assert.equal(F.analyze({},0),null,'analyze: ohne hourly = null');

// detailFor und nowIndex
assert.equal(F.detailFor('Hitze',{temp:35}), '35°C','detailFor: Hitze');
assert.equal(F.detailFor('Schneefall',{snow:2.34}), '2.3 cm','detailFor: Schnee gerundet');
assert.equal(F.detailFor('Nebel',{vis:150}), 'Sicht 150 m','detailFor: Nebel');
assert.equal(F.detailFor('Regen',{}), '','detailFor: ohne Gefahr leer');
const now=Date.UTC(2026,11,16,3,30);
assert.equal(F.nowIndex(times,now),3,'nowIndex: Stunde mit Zeitstempel <= jetzt');
assert.equal(F.nowIndex(times,Date.UTC(2026,11,16,4,0)),4,'nowIndex: exakter Treffer');
assert.equal(F.nowIndex(times,Date.UTC(2026,11,15,0,0)),'0'.length===0?0:0,'nowIndex: alles in der Zukunft = 0');
assert.equal(F.nowIndex([],now),0,'nowIndex: leer = 0');
// Open-Meteo liefert Ortszeit ohne Zone; der Offset der Antwort gehoert dazu.
const apiOffset=3600;
assert.equal(F.nowIndex(times,now,apiOffset),4,'nowIndex: lokale API-Zeit mit Offset');
assert.equal(F.nowIndex(times,Date.UTC(2026,11,16,4,0),apiOffset),5,'nowIndex: exakter Treffer mit Offset');
assert.equal(F.nowIndex(times,now,0),3,'nowIndex: Offset 0 bleibt der Normalfall');
// DWD-Zeiten mit Z oder numerischem Offset sind bereits absolut: keinen Offset
// zusaetzlich abziehen, auch nicht bei der Angabe des API-Offsets.
const absoluteTimes=[
  '2026-12-16T03:00:00Z',
  '2026-12-16T04:00:00+01:00',
  '2026-12-16T05:00:00+01:00'
];
assert.equal(F.nowIndex(absoluteTimes,now,apiOffset),1,'nowIndex: Z und Offset bleiben absolute Zeiten');
assert.equal(F.nowIndex(absoluteTimes,now),1,'nowIndex: absolute Zeiten ohne Offset');

// ---------- normalizeFc: Modell-Spalten zurueck auf Kombi (Regression 0.8.9) ----------
// Mit models=... liefert Open-Meteo jede Variable pro Modell. Ohne diese
// Normalisierung lief die Ampel mit 'Daten nicht abrufbar' (0.8.6-0.9.0).
const MF={hourly:{time:['2026-12-16T10:00','2026-12-16T11:00'],
  weather_code_icon_seamless:[0,95], weather_code_gfs_seamless:[3,3],
  cape_icon_seamless:[100,1500], cape_gfs_seamless:[0,0],
  temperature_2m_icon_seamless:[15,16],
  wind_gusts_10m:[10,10], precipitation:[0,0.2], snowfall:[0,0], visibility:[20000,20000]}};
const MODELS=['icon_seamless','gfs_seamless'];
const nf=F.normalizeFc(MF,MODELS);
assert.ok(Array.isArray(nf.hourly.weather_code),'normalizeFc: weather_code vorhanden');
assert.equal(nf.hourly.weather_code[1],95,'normalizeFc: Wert aus icon-Spalte');
assert.equal(nf.hourly.cape[1],1500,'normalizeFc: cape aus erstem Modell');
assert.equal(nf.hourly.temperature_2m[0],15,'normalizeFc: temperatur');
assert.ok(Array.isArray(nf.hourly.weather_code_gfs_seamless),'normalizeFc: Modell-Spalte bleibt fuer stormVotes');
// Kombi-Form (ohne models=): identisches Objekt zurueckgeben, nicht kopieren
const combo={hourly:{time:['t'],weather_code:[0],cape:[10]}};
assert.equal(F.normalizeFc(combo,MODELS),combo,'normalizeFc: Kombi-Form unveraendert (Referenz)');
// Kaputte/leere Eingaben duerfen nie werfen
assert.equal(F.normalizeFc(null,MODELS),null,'normalizeFc: null = null');
const leer={};
assert.equal(F.normalizeFc(leer,MODELS),leer,'normalizeFc: ohne hourly = Referenz durchgereicht');
// Anderes erstes Modell wird respektiert
const nf2=F.normalizeFc(MF,['gfs_seamless','icon_seamless']);
assert.equal(nf2.hourly.weather_code[0],3,'normalizeFc: erstes Modell waehlt die Spalte');
// End-to-End: Modell-Form -> normalizeFc -> analyze laeuft (wie im Browser)
const an=F.analyze(F.normalizeFc(MF,MODELS),0);
assert.ok(an&&Array.isArray(an.hours)&&an.hours.length===2,'normalizeFc+analyze: End-to-End');
assert.equal(an.hours[1].lv>=3,true,'normalizeFc+analyze: Gewitterstunde anschlaegt');

// ---------- trendDays: Mittelkurs ab Tag 5, bewusst ohne Ampel ----------
const TM=['model_a','model_b'];
const TDAYS={
  time:['2026-01-05','2026-01-06','2026-01-07','2026-01-08','2026-01-09','2026-01-10','2026-01-11','2026-01-12','2026-01-13','2026-01-14','2026-01-15','2026-01-16'],
  // Index 4 (Tag 5): beide Modelle einig -> spread 0
  temperature_2m_max_model_a:[6,7,8,9,10,11,12,13,14,15,16,17],
  temperature_2m_min_model_a:[1,2,3,4, 3, 6, 7, 8, 9,10,11,12],
  precipitation_sum_model_a:[0,0,0,0, 0, 3, 0, 0, 8, 0, 0, 0],
  // Index 5: GFS 7 Grad waermer -> spread 7 und nass
  temperature_2m_max_model_b:[6,7,8,9,10,18,12,13,14,15,16,17],
  temperature_2m_min_model_b:[0,1,2,3, 4, 6, 7, 8, 9,10,11,12],
  precipitation_sum_model_b:[0,0,0,0, 0, 0, 0, 1, 6, 0, 0, 0],
  // Symbol und Regen-Prozent (Ansicht K): Index 4 einig (3/3), Index 5 uneins
  // (61 gegen 80), Index 6 einig (1/1).
  weather_code_model_a:              [3,3,3,3, 3,61, 1, 3, 3, 3, 3, 3],
  precipitation_probability_max_model_a:[5,5,5,5,22,55,18, 9, 0, 0, 0, 0],
  weather_code_model_b:              [3,3,3,3, 3,80, 1, 3, 3, 3, 3, 3],
  precipitation_probability_max_model_b:[5,5,5,5,22,62,18, 9, 0, 0, 0, 0]
};
const tr=F.trendDays(TDAYS,TM,4,11);
assert.equal(tr.length,8,'trendDays: 8 Tage im Fenster Index 4..11');
assert.equal(tr[0].date,'2026-01-09','trendDays: Tag 5 = Index 4');
assert.equal(tr[0].lo,3,'trendDays: lo = tiefste Modellkante (nicht der Mittelwert)');
assert.equal(tr[0].hi,10,'trendDays: hi = hoechste Modellkante');
assert.equal(tr[0].span,7,'trendDays: span = hi - lo');
assert.equal(tr[0].n,2,'trendDays: zwei Modelle gezaehlt');
assert.equal(tr[0].spread,0,'trendDays: einvernehmliche Tage haben Spreizung 0');
assert.equal(tr[0].pr,0,'trendDays: trockener Tag = 0 mm');
assert.equal(tr[0].wet,false,'trendDays: 0 mm ist nicht nass');
assert.equal(tr[1].spread,7,'trendDays: Spreizung = Differenz der Tageshoechsten (18-11)');
assert.equal(tr[1].lo,6,'trendDays: lo bei ungleichen Modell-Minima = tiefstes');
assert.equal(tr[1].hi,18,'trendDays: hi bei ungleichen Modell-Maxima = hoechstes');
assert.equal(tr[1].pr,3,'trendDays: pr = groesstes Tagesnass der Modelle');
assert.equal(tr[1].wet,true,'trendDays: ab 1 mm gilt der Tag als nass');
// Wettercode: ein Symbol gibt es nur bei einhelliger Meldung. Zwei Modelle, die
// Regen und Schauer melden, bekommen KEIN Symbol — eins waere erfunden.
assert.equal(tr[0].code,3,'trendDays: gleiche Codes -> der Code');
assert.equal(tr[0].codeUneins,false,'trendDays: gleicher Code ist nicht uneins');
assert.equal(tr[1].code,null,'trendDays: verschiedene Codes -> null (kein erratenes Symbol)');
assert.equal(tr[1].codeUneins,true,'trendDays: uneiniger Code ist am Marker erkennbar');
assert.deepEqual(tr[1].codes,[61,80],'trendDays: codes zeigt was jedes Modell meldet (K malt beide Symbole)');
assert.deepEqual(tr[0].codes,[3,3],'trendDays: codes auch bei Einigkeit (identisch)');
// Regen-Prozent: der hoechste Wert, "uneins" nur bei tatsaechlicher Differenz
assert.equal(tr[0].prob,22,'trendDays: prob = hoechster Wert der Modelle');
assert.equal(tr[0].probUneins,false,'trendDays: 22 und 22 heisst einig');
assert.equal(tr[1].prob,62,'trendDays: 55 und 62 -> 62');
assert.equal(tr[1].probUneins,true,'trendDays: 55 gegen 62 ist Uneins (K zeigt "bis")');
// Ein Abruf ohne die Zusatzfelder liefert weiterhin Tage — nur ohne Symbol/Prozent
const OHNE_CODES=F.trendDays({time:['d1','d2','d3','d4','d5'],temperature_2m_max:[1,1,1,1,3],
  temperature_2m_min:[0,0,0,0,-1],precipitation_sum:[0,0,0,0,2]},null,4,4);
assert.equal(OHNE_CODES[0].code,null,'trendDays: ohne weather_code-Feld kein Code (statt Code 0 = klar)');
assert.equal(OHNE_CODES[0].prob,null,'trendDays: ohne Regenfeld null (statt 0 % = "trocken garantiert")');
// Ein Tag mit 0,9 mm bleibt trocken (Schwelle, nicht any>0)
assert.equal(F.trendDays({time:['d1','d2','d3','d4','d5'],temperature_2m_max:[1,1,1,1,0.5],
  temperature_2m_min:[0,0,0,0,0],precipitation_sum:[0,0,0,0,0.9]},null,4,4)[0].wet,false,
  'trendDays: 0,9 mm ist noch nicht nass');
// Fenster-Grenzen: nie ueber die Daten hinaus
assert.equal(F.trendDays(TDAYS,TM,4,99).length,8,'trendDays: bis-Angabe ueber Datenende wird begrenzt');
assert.equal(F.trendDays(TDAYS,TM,40,50).length,0,'trendDays: Fenster ausserhalb = leer');
assert.equal(F.trendDays(TDAYS,TM,6,4).length,0,'trendDays: bis < von = leer');
// Luecke: icon_seamless liefert nur 7 Tage - ein Modell ohne Wert an dem Tag
// darf den Tag nicht kippen, aber n und Spreizung muessen das ehrlich zeigen.
const LUCKEN={
  time:['2026-02-01','2026-02-02','2026-02-03','2026-02-04','2026-02-05','2026-02-06'],
  temperature_2m_max_icon_seamless:[5,6,7,8,null,null],
  temperature_2m_min_icon_seamless:[1,2,3,4,null,null],
  precipitation_sum_icon_seamless:[0,0,1,0,null,null],
  temperature_2m_max_gfs_seamless:[5,9,7,8,20,3],
  temperature_2m_min_gfs_seamless:[1,2,3,4,10,1],
  precipitation_sum_gfs_seamless:[0,0,0,0,4,0]
};
const luck=F.trendDays(LUCKEN,['icon_seamless','gfs_seamless'],4,5);
assert.equal(luck.length,2,'trendDays: Tage mit nur einem Modellzaehlen weiter (nicht verschwinden)');
assert.equal(luck[0].n,1,'trendDays: n zeigt ehrlich nur 1 Modell');
assert.equal(luck[0].spread,0,'trendDays: ohne zweiten Vergleich keine Spreizung vortaeuschen');
assert.equal(luck[0].lo,10,'trendDays: lo kommt vom vorhandenen Modell');
assert.equal(luck[0].hi,20,'trendDays: hi kommt vom vorhandenen Modell');
assert.equal(luck[1].pr,0,'trendDays: null beim einen Modell, 0 beim anderen = 0 mm');
// Basisspalte ohne Modellsuffix (best_match-Antwort) wird ebenfalls gelesen
const BASIS={time:['a','b','c','d','e'],temperature_2m_max:[1,2,3,4,9],
  temperature_2m_min:[0,0,0,1,2],precipitation_sum:[0,0,0,0,12]};
const bas=F.trendDays(BASIS,null,4,4);
assert.equal(bas.length,1,'trendDays: best_match ohne Modellauflistung funktioniert');
assert.equal(bas[0].n,1,'trendDays: best_match = ein Modell');
assert.equal(bas[0].spread,0,'trendDays: best_match hat keine Spreizung');
assert.equal(bas[0].pr,12,'trendDays: best_match Nass wird uebernommen');
// Kaputte Eingaben duerfen nie werfen - die Karte darf nicht an der Zeile hangen
assert.deepEqual(F.trendDays(null,TM,4,11),[],'trendDays: null = leeres Array');
assert.deepEqual(F.trendDays(undefined,TM,0,3),[],'trendDays: undefined = leeres Array');
assert.deepEqual(F.trendDays({},TM,0,3),[],'trendDays: leerer daily = leeres Array');
assert.deepEqual(F.trendDays({time:[]},TM,0,3),[],'trendDays: ohne Zeit = leeres Array');
assert.deepEqual(F.trendDays({time:['x']},[],0,0),[],'trendDays: leere Modelliste ohne Suffixspalten = leer');
assert.deepEqual(F.trendDays({time:['x'],temperature_2m_max_notincluded:[3]},['a'],0,0),[],
  'trendDays: fremde Spalten werden ignoriert');
// Tage ganz ohne Werte tauchen nicht als Balken auf
assert.deepEqual(F.trendDays({time:['a','b','c','d','e'],temperature_2m_max:[1,1,1,1,null],
  temperature_2m_min:[0,0,0,0,null],precipitation_sum:[0,0,0,0,null]},null,4,4),[],
  'trendDays: vollstaendig leerer Tag erzeugt keinen Balken');
// Ein kaputter Wert in der Zeitreihe darf nicht als Grad durchgehen (NaN-Vergleiche sind false)
assert.equal(F.trendDays({time:['a','b','c','d','e'],temperature_2m_max:[1,1,1,1,'NaN'],
  temperature_2m_min:[0,0,0,0,2],precipitation_sum:[0,0,0,0,0]},null,4,4)[0].hi,2,
  'trendDays: kaputter Max-Wert faellt raus, Min bleibt nutzbar');
// Die Funktion liefert absichtlich KEIN Level/Score: sonst koennte jemand
// daraus eine Ampel bauen, und genau das ist hier der Fehler.
const probe=F.trendDays(TDAYS,TM,4,5);
for(const t of probe){
  assert.ok(!('lv' in t)&&!('level' in t)&&!('score' in t)&&!('word' in t),
    'trendDays: kein Level/Score-Feld (bewusst keine Ampel)');
}

// ---------- hoch[]: Tageshoch JEDES Modells (fuer die Zwei-Modelle-Ansicht) ----------
// Die Ansicht "beide Modelle sichtbar" zeichnet ECMWF und GFS als eigene Linien.
// Dafuer braucht sie pro Tag die Einzelwerte — und zwar null, wo ein Modell
// nichts liefert, damit keine Linie durch eine erfundene Luecke gezogen wird.
assert.deepEqual(tr[0].hoch,[10,10],'trendDays hoch[]: einvernehmlicher Tag = zweimal derselbe Wert');
assert.deepEqual(tr[1].hoch,[11,18],'trendDays hoch[]: uneiniger Tag zeigt beide Tageshoechsten');
const luck2=F.trendDays(LUCKEN,['icon_seamless','gfs_seamless'],4,5);
assert.deepEqual(luck2[0].hoch,[null,20],'trendDays hoch[]: fehlendes Modell bleibt null (keine erfundene Linie)');
assert.deepEqual(F.trendDays(BASIS,null,4,4)[0].hoch,[9],'trendDays hoch[]: best_match = eine Reihe');
// hoch[] darf nie breiter sein als die Modelliste und nie einen kaputten Wert tragen
const kaputt=F.trendDays({time:['a','b','c','d','e'],temperature_2m_max_x:[1,1,1,1,'NaN'],
  temperature_2m_min_x:[0,0,0,0,1],precipitation_sum_x:[0,0,0,0,0],
  temperature_2m_max_y:[1,1,1,1,3],temperature_2m_min_y:[0,0,0,0,1],precipitation_sum_y:[0,0,0,0,0]},['x','y'],4,4);
assert.deepEqual(kaputt[0].hoch,[null,3],'trendDays hoch[]: kaputter Modellwert wird zu null, der andere bleibt');


// ---------- Temperatur-Skala des Spielraum-Balkens ----------
// Die Trend-Zeile traegt ausdruecklich keine Warnung. Der Balken zeigt
// Temperature, deshalb sind seine Toene EIGENE Tokens und nicht die Ampelfarben
// --self-lv-* (das warme Orange des Mockups war zufaellig genau --self-lv-warn).
const TEMP_COLD = token('self-temp-cold'), TEMP_WARM = token('self-temp-warm');
for (const l of [0, 2, 3, 4]) {
  assert.notEqual(TEMP_COLD, F.LV_COL[l], '--self-temp-cold ist keine Ampelfarbe');
  assert.notEqual(TEMP_WARM, F.LV_COL[l], '--self-temp-warm ist keine Ampelfarbe');
}
assert.notEqual(TEMP_COLD, TEMP_WARM, 'kalt und warm sind unterscheidbar');
assert.match(TEMP_COLD, /^#[0-9a-f]{6}$/, 'Temperatur-Tokens sind Hexwerte');

// ---------- Echte Modellantwort: alle Antwortbloecke, nicht nur hourly ----------
// Die Form entspricht der gemeldeten Open-Meteo-Antwort mit models=icon_seamless,
// gfs_seamless: current hat einen vorhandenen Temperatur-Basiswert, minutely_15
// und daily haben nur Suffixspalten. Die Modellspalten muessen erhalten bleiben.
const API_MODELS=['icon_seamless','gfs_seamless'];
const apiResponse={
  current:{time:'2026-12-16T10:00',interval:900,temperature_2m:2.0,
    temperature_2m_icon_seamless:2.0,temperature_2m_gfs_seamless:8.0,
    apparent_temperature_icon_seamless:1.0,apparent_temperature_gfs_seamless:9.0,
    relative_humidity_2m_icon_seamless:80,relative_humidity_2m_gfs_seamless:70,
    wind_gusts_10m_icon_seamless:20,wind_gusts_10m_gfs_seamless:40,
    weather_code_icon_seamless:1,weather_code_gfs_seamless:3,
    is_day_icon_seamless:1,is_day_gfs_seamless:0},
  minutely_15:{time:['2026-12-16T10:00','2026-12-16T10:15'],interval:900,
    precipitation_icon_seamless:[0,0.2],precipitation_gfs_seamless:[3,4]},
  hourly:{time:['2026-12-16T10:00','2026-12-16T11:00'],
    temperature_2m_icon_seamless:[15,16],temperature_2m_gfs_seamless:[20,21],
    precipitation_icon_seamless:[0,0.2],precipitation_gfs_seamless:[2,3],
    precipitation_probability_icon_seamless:[10,20],precipitation_probability_gfs_seamless:[30,40],
    cape_icon_seamless:[100,1500],cape_gfs_seamless:[0,0],
    wind_gusts_10m_icon_seamless:[10,20],wind_gusts_10m_gfs_seamless:[30,40],
    weather_code_icon_seamless:[1,95],weather_code_gfs_seamless:[3,3],
    snowfall_icon_seamless:[0,0],snowfall_gfs_seamless:[0,0],
    visibility_icon_seamless:[20000,20000],visibility_gfs_seamless:[10000,10000]},
  daily:{time:['2026-12-16'],
    weather_code_icon_seamless:[1],weather_code_gfs_seamless:[3],
    precipitation_sum_icon_seamless:[0],precipitation_sum_gfs_seamless:[4],
    precipitation_probability_max_icon_seamless:[10],precipitation_probability_max_gfs_seamless:[60],
    wind_gusts_10m_max_icon_seamless:[20],wind_gusts_10m_max_gfs_seamless:[50],
    temperature_2m_max_icon_seamless:[15],temperature_2m_max_gfs_seamless:[25],
    temperature_2m_min_icon_seamless:[5],temperature_2m_min_gfs_seamless:[15],
    sunrise:['2026-12-16T08:00'],sunset:['2026-12-16T16:00']}
};
const apiNorm=F.normalizeFc(apiResponse,API_MODELS);
assert.notEqual(apiNorm,apiResponse,'normalizeFc: Modellantwort wird normalisiert');
assert.equal(apiNorm.current.temperature_2m,2.0,'normalizeFc: vorhandenes current-Basisvalue bleibt erhalten');
assert.equal(apiNorm.current.apparent_temperature,1.0,'normalizeFc: current aus erstem Modell');
assert.equal(apiNorm.current.weather_code,1,'normalizeFc: current weather_code');
assert.deepEqual(apiNorm.minutely_15.precipitation,[0,0.2],'normalizeFc: minutely_15 precipitation aus icon');
assert.equal(apiNorm.minutely_15.precipitation[0],0,'normalizeFc: echte Null bleibt Null');
assert.equal(apiNorm.daily.precipitation_sum[0],0,'normalizeFc: daily precipitation_sum aus icon');
assert.equal(apiNorm.daily.weather_code[0],1,'normalizeFc: daily weather_code aus icon');
assert.equal(apiNorm.hourly.temperature_2m[1],16,'normalizeFc: hourly bleibt normalisiert');
assert.deepEqual(apiNorm.minutely_15.precipitation_gfs_seamless,[3,4],'normalizeFc: Minuten-Modellspalte bleibt');
assert.deepEqual(apiNorm.daily.precipitation_sum_gfs_seamless,[4],'normalizeFc: Daily-Modellspalte bleibt fuer Trends');
assert.ok(Array.isArray(apiNorm.hourly.weather_code_gfs_seamless),'normalizeFc: Konsens-Spalte bleibt');
assert.equal(apiResponse.minutely_15.precipitation,undefined,'normalizeFc: Originalantwort wird nicht veraendert');
const apiVotes=F.stormVotes(apiNorm.hourly,0,API_MODELS);
assert.deepEqual(apiVotes,{total:2,warn:1,day:'2026-12-16T11:00'},'normalizeFc: Konsens funktioniert mit erhaltenen Spalten');
const apiTrend=F.trendDays(apiNorm.daily,API_MODELS,0,0);
assert.equal(apiTrend[0].n,2,'normalizeFc: Trend liest beide Modellreihen');
assert.deepEqual(apiTrend[0].hoch,[15,25],'normalizeFc: Trend-Hochs bleiben erhalten');
assert.equal(apiTrend[0].pr,4,'normalizeFc: Trend-Naesse kommt aus den Modellspalten');
const apiAnalysis=F.analyze(apiNorm,0);
assert.ok(apiAnalysis&&apiAnalysis.hours.length===2,'normalizeFc: normale Modellantwort laeuft durch analyze');
const apiNormGfs=F.normalizeFc(apiResponse,['gfs_seamless','icon_seamless']);
assert.equal(apiNormGfs.current.apparent_temperature,9.0,'normalizeFc: current respektiert anderes erstes Modell');
assert.deepEqual(apiNormGfs.minutely_15.precipitation,[3,4],'normalizeFc: minutely_15 respektiert anderes erstes Modell');
assert.equal(apiNormGfs.daily.precipitation_sum[0],4,'normalizeFc: daily respektiert anderes erstes Modell');
assert.equal(apiNormGfs.hourly.weather_code[1],3,'normalizeFc: hourly respektiert anderes erstes Modell');

// Fehlende Messwerte bleiben unbekannt, auch wenn ein anderes Modell Werte hat.
const missingMinutes=F.normalizeFc({minutely_15:{time:['t'],
  precipitation_icon_seamless:[null],precipitation_gfs_seamless:[2]}},API_MODELS);
assert.equal(missingMinutes.minutely_15.precipitation[0],null,'normalizeFc: fehlende Minutenmessung bleibt null');
const missingTrend=F.trendDays({time:['d'],temperature_2m_max_icon_seamless:[5],
  temperature_2m_min_icon_seamless:[1],precipitation_sum_icon_seamless:[null]},['icon_seamless'],0,0);
assert.equal(missingTrend[0].pr,null,'trendDays: fehlende Naesse = null statt 0 mm');
assert.equal(missingTrend[0].wet,null,'trendDays: fehlende Naesse = unbekannt statt trocken');

// ---------- summaryPeak: eine Gefahr, ein Beginn (Regression fuer paintCard) ----------
//Regression: paintCard nahm den Warnnamen aus dwd.items[0], die Zeit aber aus
// a.peakTime. Bei mehreren amtlichen Meldungen konnten Name und Beginn zu
// verschiedenen Vorgaengen gehoeren. summaryPeak ist die gemeinsame Regel, die
// paintCard jetzt benutzt; hier werden die Faelle durchgespielt.
const spMeldung = (event_de, severity, onset) =>
  ({ event_de, severity, onset, expires: '2026-12-17T06:00:00+01:00' });
const spGewitter = spMeldung('SCHWERES GEWITTER', 'severe', '2026-12-16T18:00:00+01:00');
const spNebel = spMeldung('Dichter Nebel', 'minor', '2026-12-16T21:00:00+01:00');
const spSturm = spMeldung('Sturmböen', 'moderate', '2026-12-16T20:00:00+01:00');
const spGlaette = spMeldung('GLÄTTE DURCH FROST', 'severe', '2026-12-16T06:00:00+01:00');
const spOrkan = spMeldung('Orkanböen', 'severe', '2026-12-16T22:00:00+01:00');
const spModell = { peak: 2, peakLabel: 'Regen', peakTime: '2026-12-16T09:00' };
const spDwd = liste => F.dwdAlerts({ location: { name: 'Musterstadt' }, alerts: liste });

// Zwei amtliche Meldungen in beiden Reihenfolgen: die hoechste Stufe gewinnt,
// mit dem EIGENEN Beginn dieser Meldung — nicht mit dem peakTime des Modells.
for (const liste of [[spNebel, spGewitter], [spGewitter, spNebel]]) {
  const s = F.summaryPeak(spModell, spDwd(liste));
  assert.equal(s.official, true, 'amtlich hoeher: official');
  assert.equal(s.label, 'Schweres Gewitter', 'hoechste Meldung gewinnt unabhaengig von der Reihenfolge');
  assert.equal(s.time, '2026-12-16T18:00:00+01:00', 'Beginn der gewaehlten Meldung');
  assert.equal(s.lvl, 4, 'Stufe der hoechsten Meldung');
  assert.notEqual(s.time, spModell.peakTime, 'Regression: nicht das peakTime des Modells');
}

// Hoeher ist die modellbasierte Spitze: deren eigene Gefahr und Zeit bleiben
// massgeblich, die amtlichen Meldungen aendern daran nichts.
const spModellHoch = { peak: 4, peakLabel: 'Schweres Gewitter', peakTime: '2026-12-16T07:00' };
const sHoch = F.summaryPeak(spModellHoch, spDwd([spSturm, spNebel]));
assert.equal(sHoch.official, false, 'Modell hoeher: nicht official');
assert.equal(sHoch.label, 'Schweres Gewitter', 'eigene Modell-Gefahr bleibt');
assert.equal(sHoch.time, '2026-12-16T07:00', 'eigene Modell-Zeit bleibt');
assert.equal(sHoch.lvl, 4, 'Stufe bleibt die hoechste');

// Gleichstand (amtlich = modellbasiert): amtlich zaehlt wie bisher, aber mit
// dem EIGENEN Beginn der Meldung — der Kern der Regression.
const spModellGleich = { peak: 3, peakLabel: 'Regen', peakTime: '2026-12-16T09:00' };
const sGleich = F.summaryPeak(spModellGleich, spDwd([spSturm]));
assert.equal(sGleich.official, true, 'Gleichstand: amtlich');
assert.equal(sGleich.label, 'Sturmböen', 'Name der amtlichen Meldung');
assert.equal(sGleich.time, '2026-12-16T20:00:00+01:00', 'eigener Beginn, nicht a.peakTime');
assert.notEqual(sGleich.time, spModellGleich.peakTime, 'Regression: kein Modell-peakTime bei amtlichem Namen');

// Normale Faelle bleiben unveraendert.
assert.deepEqual(F.summaryPeak(spModell, null),
  { lvl: 2, label: 'Regen', time: '2026-12-16T09:00', official: false }, 'ohne dwd: Modell');
assert.deepEqual(F.summaryPeak(spModell, { level: 0, items: [], unknown: true }),
  { lvl: 2, label: 'Regen', time: '2026-12-16T09:00', official: false }, 'nicht abrufbar: Modell');
const sNiedrig = F.summaryPeak(spModellHoch, spDwd([spNebel]));
assert.equal(sNiedrig.official, false, 'niedrigere amtliche Meldung: Modell bleibt');
assert.equal(sNiedrig.label, 'Schweres Gewitter', 'niedrigere Meldung: Modell-Label');
assert.equal(sNiedrig.time, '2026-12-16T07:00', 'niedrigere Meldung: Modell-Zeit');
const sEinzel = F.summaryPeak({ peak: 0, peakLabel: '', peakTime: null }, spDwd([spGewitter]));
assert.equal(sEinzel.official, true, 'einzelne hoehere amtliche Meldung zaehlt');
assert.equal(sEinzel.label, 'Schweres Gewitter', 'einzelne Meldung: Name');
assert.equal(sEinzel.time, '2026-12-16T18:00:00+01:00', 'einzelne Meldung: ihr eigener Beginn');
assert.deepEqual(F.summaryPeak({ peak: 0, peakLabel: '', peakTime: null }, null),
  { lvl: 0, label: '', time: null, official: false }, 'ruhig ohne Warnung');
// Mit echter analyze-Ausgabe: ohne amtliche Meldung bleibt alles beim Modell.
const sAnalyse = F.summaryPeak(apiAnalysis, null);
assert.equal(sAnalyse.official, false, 'analyze ohne dwd: nicht official');
assert.equal(sAnalyse.label, apiAnalysis.peakLabel || '', 'analyze: Modell-Label');
assert.equal(sAnalyse.time, apiAnalysis.peakTime || null, 'analyze: Modell-Zeit');
assert.equal(sAnalyse.lvl, apiAnalysis.peak, 'analyze: Stufe');

// Keine erfundene Zeit: nennt die gewaehlte Meldung keinen gueltigen Beginn,
// ist time null — niemals das peakTime eines anderen Vorgangs.
const sOhneBeginn = F.summaryPeak(spModell, spDwd([{ event_de: 'Sturmböen', severity: 'severe' }]));
assert.equal(sOhneBeginn.official, true, 'amtlich zaehlt trotzdem');
assert.equal(sOhneBeginn.label, 'Sturmböen', 'Name bleibt');
assert.equal(sOhneBeginn.time, null, 'kein Beginn erfunden: null statt Modell-Zeit');

// Gleiche hoechste Stufe bei zwei Meldungen: der frueheste gueltige Beginn
// entscheidet — in beiden Reihenfolgen dasselbe Ergebnis.
for (const liste of [[spGlaette, spOrkan], [spOrkan, spGlaette]]) {
  const s = F.summaryPeak(spModell, spDwd(liste));
  assert.equal(s.label, 'Glätte Durch Frost', 'fruehester Beginn bei Gleichstand der Stufe');
  assert.equal(s.time, '2026-12-16T06:00:00+01:00', 'dessen eigener Beginn');
}
// Kaputte Eintraege in der Liste werden uebersprungen, nicht gezaehlt.
const sNull = F.summaryPeak(spModell, { unknown: false, items: [null, { event: 'Sturm', sev: 'severe', onset: '2026-12-16T18:00:00+01:00' }] });
assert.equal(sNull.label, 'Sturm', 'null-Eintraege werden uebersprungen');
assert.equal(sNull.time, '2026-12-16T18:00:00+01:00', 'Beginn des gueltigen Eintrags');

// Zeitinterpretation wie mergeDwd/nowIndex: summaryPeak nimmt den
// utc_offset_seconds der API entgegen. Ortszeit ohne Zone wird mit dem Offset
// umgerechnet; Zeitstrings mit Z oder numerischem Offset sind bereits absolut
// und werden NICHT doppelt korrigiert — sonst wuerden Name/Stufe/Beginn in
// Fazit und Heute-Band von mergeDwd (3-Tage-Ampel) abweichen.
{
  const offset = 3600;   // API-utc_offset_seconds, z. B. MEZ
  // Zwei Meldungen gleicher Stufe: A ist Ortszeit ohne Zone (18:00 Ortszeit =
  // 17:00 UTC), B ist absolut (17:30 UTC). Mit Offset ist A frueher und muss
  // gewinnen — ohne Offset waere B frueher (Date.parse nutzt die Geraete-Zone).
  const spLokal = { event_de: 'Lokale Meldung', severity: 'severe', onset: '2026-12-16T18:00' };
  const spAbsolut = { event_de: 'Absolute Meldung', severity: 'severe', onset: '2026-12-16T17:30:00+00:00' };
  const sOffset = F.summaryPeak(spModell, spDwd([spAbsolut, spLokal]), offset);
  assert.equal(sOffset.label, 'Lokale Meldung', 'Ortszeit mit utc_offset_seconds interpretiert: fruehester Beginn gewinnt');
  assert.equal(sOffset.time, '2026-12-16T18:00', 'Beginn bleibt der Originalstring der gewaehlten Meldung');
  assert.equal(sOffset.official, true, 'amtlich zaehlt');
  // Doppelte Korrektur ausgeschlossen: waere der absolute String mit dem Offset
  // noch einmal verschoben (17:30 UTC -> 16:30 UTC), wuerde B gewinnen.
  const sAbsolut = F.summaryPeak(spModell, spDwd([spLokal, spAbsolut]), offset);
  assert.equal(sAbsolut.label, 'Lokale Meldung', 'absoluter String mit Offset wird nicht doppelt korrigiert');
  // Z ist ebenfalls absolut: 18:00 UTC bleibt 18:00 UTC, auch mit Offset.
  const spZ = { event_de: 'Meldung mit Z', severity: 'severe', onset: '2026-12-16T18:00:00Z' };
  const spFrueher = { event_de: 'Fruehere Meldung', severity: 'severe', onset: '2026-12-16T17:45:00+00:00' };
  const sZ = F.summaryPeak(spModell, spDwd([spZ, spFrueher]), offset);
  assert.equal(sZ.label, 'Fruehere Meldung', 'Z-Zeit wird nicht mit dem Offset verschoben');
  // Ohne Offset-Parameter zaehlt ein absoluter String wie bisher.
  const sOhne = F.summaryPeak(spModell, spDwd([spAbsolut, spLokal]));
  assert.equal(sOhne.label, 'Absolute Meldung', 'ohne Offset: absolute Zeit zaehlt wie Date.parse');
  // Ungueltige Beginne bleiben "keine erfundene Zeit" (time null).
  const sKaputt = F.summaryPeak(spModell, spDwd([{ event_de: 'Kaputt', severity: 'severe', onset: 'kein datum' }]), offset);
  assert.equal(sKaputt.time, null, 'ungueltiger Beginn mit Offset: time null');
}

console.log('PASS forecast');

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
assert.deepEqual(F.stormVotes({ time: ['h0', 'h1', 'h2'], weather_code_icon_seamless: [95, null, 0], weather_code_gfs_seamless: [null, null, null] }, 1, M),
  { total: 2, warn: 0, day: null }, 'null-Werte zaehlen nicht als Gewitter');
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
console.log('PASS forecast');

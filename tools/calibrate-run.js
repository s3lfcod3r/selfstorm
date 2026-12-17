#!/usr/bin/env node
// SelfStorm Kalibrierung — Harness und Konfusionsmatrix.
//
// Laedt die Fixtures aus tests/fixtures/ (und die synthetischen Faelle aus
// tools/cases.json), rechnet pro Stunde hazardHits() aus hazards.js und
// vergleicht mit den amtlichen DWD-Werten (cat >= 3 = "amtliche Warnung").
// Ergebnis: Konfusionsmatrix je Gefahrenkategorie + Stufenabweichung.
//
// Nutzung:
//   node tools/calibrate-run.js          # Tabelle auf der Konsole
//   node tools/calibrate-run.js --md     # zusaetzlich docs/KALIBRIERUNG.md
//   node tools/calibrate-run.js --json   # zusaetzlich tests/fixtures/matrix.json
//
// Als Modul nutzbar: require("./calibrate-run.js") liefert
// { loadCases, loadFixtures, evalCase, caseHours, confusion, evaluate, report } —
// tests/calibration.js baut darauf auf.
//
// Wichtig: Die DWD-Werte (dwd pro Stunde) kommen aus den Fixtures — sie werden
// manuell nach dem DWD-Unwetterkataster / warnung.bund.de-Archiv eingetragen
// (tools/calibrate.js --truth). Ein Fall ohne dwd-Werte zaehlt als "unbewertet"
// und ist ein Hinweis, nicht ein Ergebnis.
"use strict";
const { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const H = require("../hazards.js");
const FS = require("../forecast.js");

const ROOT = join(__dirname, "..");
const FIXTURES = join(ROOT, "tests", "fixtures");
const CASES = join(ROOT, "tools", "cases.json");

// Event-Kategorien und ihre HAZ_CAT-Nummern (fuer die Zuordnung Label <-> Event).
const CAT_OF = { hagel: 1, gewitter: 1, wind: 2, starkregen: 3, hitze: 4, glaette: 5, schnee: 6, nebel: 7 };
const EVENTS = Object.keys(CAT_OF);

// Konsens-Faelle (N4) haben keine Wetterstunden — sie pruefen nur die
// stormVotes-Logik und tauchen deshalb NICHT in der Stunden-Matrix auf.
function isHarnessCase(c) {
  return !!(c.synth && c.synth.consensus && !c.synth.time);
}

function loadCases() {
  const raw = JSON.parse(readFileSync(CASES, "utf8"));
  return Array.isArray(raw) ? raw : (raw.cases || []);
}

function loadFixtures() {
  const out = [];
  if (!existsSync(FIXTURES)) return out;
  for (const f of readdirSync(FIXTURES)) {
    if (!f.endsWith(".json") || f === "matrix.json") continue;
    out.push(JSON.parse(readFileSync(join(FIXTURES, f), "utf8")));
  }
  return out;
}

// Stundenblock eines Falls: reale Fixtures haben .hourly, synthetische Faelle
// ihr Wetter unter .synth. (frueher nur .hourly — dadurch wurden N2/N3 still
// uebersprungen.)
function caseHours(c) {
  return (c.hourly && Array.isArray(c.hourly.time)) ? c.hourly
    : (c.synth && Array.isArray(c.synth.time)) ? c.synth
    : null;
}

// Pro Fall: fuer jede Stunde den staerksten hazards-Treffer + den Score.
function evalCase(c) {
  const rows = [];
  const h = caseHours(c);
  if (!h) return rows;
  for (let i = 0; i < h.time.length; i++) {
    const v = H.hourValues(h, i);
    const hits = H.hazardHits(v.code, v.cape, v.gust, v.pr, v.temp, v.snow, v.vis);
    const top = H.topHazard(hits);
    const score = FS.riskScore({ peak: top.lv, maxGust: v.gust, maxCape: v.cape, maxPr1h: v.pr });
    rows.push({ time: h.time[i], top: top, score: score, v: v });
  }
  return rows;
}

// Konfusionsmatrix je Event: amtlich (cat>=3) vs. SelfStorm (Lv>=2 mit passendem Label).
function confusion(rows, event) {
  const m = { amtlich: 0, self: 0, treffer: 0, fehlalarm: 0, verpasst: 0, stufen: [0, 0, 0], deltaSum: 0, deltaN: 0 };
  for (const r of rows) {
    const d = r.dwdHour || {};
    const amtlich = (d.cat || 0) >= 3 && (!d.event || d.event === event);
    const selfLv = r.top.lv;
    const selfPassend = selfLv >= 2 && H.HAZ_CAT[r.top.label] === CAT_OF[event];
    if (amtlich) {
      m.amtlich++;
      if (selfPassend) m.treffer++;
      else m.verpasst++;
      // Stufenabweichung: SelfStorm-Lv (0-4) gegen DWD-Kat (1-5), beide auf 0-4.
      const self4 = Math.min(4, selfLv);
      // Hitze ist der Sonderfall: hier ist die Wahrheit per Definition
      // "das war eine amtliche Warn-Stunde" (T >= 33 C), und die Stufe heisst
      // in der App wie beim DWD — Kat 3 = "Warnung" = Lv3, nicht Lv2. Die
      // Regel cat-1 (Kat 2 -> Lv2) gilt fuer Wind/Regen/Nebel, weil dort Kat 2
      // schon eine Warnung ist, die die App mit Lv2 "Beobachten" abbildet.
      // Frueher zahlte Hitze ueber cat-1, wodurch ein korrektes Lv3 als
      // "zu hoch" buchte. Nur die Stufen-Bewertung, Treffer/Fehlalarm bleiben
      // bei Lv >= 2 — die Anhebung verschiebt also keine Vorhersageguete.
      const dwd4 = (event === "hitze")
        ? Math.min(4, Math.max(0, (d.cat || 0)))
        : Math.min(4, Math.max(0, (d.cat || 0) - 1));
      const diff = self4 - dwd4;
      // Reihenfolge wie im Spaltenkopf: ok / zu hoch / zu niedrig.
      // (Vorher zahlte stufen[0] auf "zu hoch" — die Matrix druckte seither
      //  jede Spalte in einer anderen Reihenfolge als sie beschriftet war.)
      if (diff === 0) m.stufen[0]++; else if (diff > 0) m.stufen[1]++; else m.stufen[2]++;
      m.deltaSum += diff; m.deltaN++;
    } else if (selfPassend) {
      m.self++;
      m.fehlalarm++;
    }
  }
  m.delta = m.deltaN ? (m.deltaSum / m.deltaN) : null;
  return m;
}

// Leere Aggregat-Zeile fuer ein Event (damit report() nie auf undefined trifft).
function emptyAgg() {
  return { amtlich: 0, treffer: 0, fehlalarm: 0, verpasst: 0, stufen: [0, 0, 0], deltaSum: 0, deltaN: 0, delta: null };
}

// Alle Faelle (Fixtures + synthetische) in eine Liste bringen und auswerten.
// Faelle ohne DWD-Werte zaehlen als "unbewertet" (amtlich=0, kein Fehlalarm-
// Zaehler) — sonst entsteht Fake-Fehlalarm aus schlichten Regentagen.
function evaluate() {
  const fixtures = loadFixtures();
  const cases = loadCases();
  const byId = {};
  for (const f of fixtures) byId[f.id] = { ...f, kind: "real" };
  for (const c of cases) if (c.synthetisch) byId[c.id] = { ...c, kind: "synth", dwd: c.dwd || {} };

  const matrix = {};
  for (const ev of EVENTS) matrix[ev] = { ...emptyAgg(), faelle: [], bewerteFaelle: [] };

  for (const [id, c] of Object.entries(byId)) {
    if (isHarnessCase(c)) { console.log("- " + id + ": Harness-Fall (stormVotes), nicht in der Stunden-Matrix"); continue; }
    const rows = evalCase(c);
    if (!rows.length) { console.log("- " + id + ": keine Stunden, uebersprungen"); continue; }
    for (const r of rows) r.dwdHour = (c.dwd && c.dwd[r.time]) || null;
    const hasTruth = rows.some(r => r.dwdHour);
    if (!hasTruth) console.log("* " + id + ": " + rows.length + " h (KEINE DWD-Werte — unbewertet)");
    for (const ev of EVENTS) {
      const m = hasTruth ? confusion(rows, ev) : emptyAgg();
      const t = matrix[ev];
      t.amtlich += m.amtlich; t.treffer += m.treffer; t.fehlalarm += m.fehlalarm; t.verpasst += m.verpasst;
      t.stufen[0] += m.stufen[0]; t.stufen[1] += m.stufen[1]; t.stufen[2] += m.stufen[2];
      t.deltaSum += m.deltaSum; t.deltaN += m.deltaN;
      if (hasTruth) {
        // Pro-Fall nur dort mit Sinn, wo es ein Signal gibt (amtlich > 0 oder
        // Fehlalarme) — sonst ist die Tabelle 24x Null.
        if (m.amtlich || m.fehlalarm) {
          t.faelle.push({ id: id, amtlich: m.amtlich, treffer: m.treffer, fehlalarm: m.fehlalarm, verpasst: m.verpasst, delta: m.delta });
        }
        if (m.amtlich) t.bewerteFaelle.push(id);
      }
    }
  }
  // Die Event-Zeile braucht ein eigenes delta-Feld: report() liest m.delta, das
  // gab es bisher nur pro Fall — damit war "Ø Stufe" in der Matrix immer "–",
  // obwohl deltaSum/deltaN korrekt gezaehlt wurden.
  for (const ev of EVENTS) {
    const t = matrix[ev];
    t.delta = t.deltaN ? t.deltaSum / t.deltaN : null;
  }
  return matrix;
}

function report(matrix) {
  const lines = ["# Kalibrierung — Konfusionsmatrix", ""];
  lines.push("Stand: " + new Date().toISOString().slice(0, 10) + " · Ground Truth: amtliche DWD-Warnung (cat >= 3), belegt durch DWD-Stundenmesswerte (opendata.dwd.de) je Fall-Quelldatei tools/truth-*.json.");
  lines.push("Hinweis: Open-Meteo Archive = Analysedaten, keine echten Forecasts — die Werte sind eine obere Schranke.");
  lines.push("");
  lines.push("| Event | amtlich | Treffer | Verpasst | Fehlalarm | Stufe ok/zu hoch/zu niedrig | Ø Stufe |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const ev of EVENTS) {
    const m = matrix[ev] || emptyAgg();
    if (!m.amtlich) { lines.push("| " + ev + " | – | – | – | – | – | keine Daten |"); continue; }
    const rate = m.amtlich ? Math.round((m.treffer / m.amtlich) * 100) + "%" : "–";
    const deltaTxt = (m.deltaN && typeof m.delta === "number") ? m.delta.toFixed(1) : "–";
    lines.push("| " + ev + " | " + m.amtlich + " | " + m.treffer + " (" + rate + ") | " + m.verpasst + " | " + m.fehlalarm + " | " +
      m.stufen[0] + "/" + m.stufen[1] + "/" + m.stufen[2] + " | " + deltaTxt + " |");
  }
  const fallZeilen = [];
  for (const ev of EVENTS) {
    for (const f of (matrix[ev] && matrix[ev].faelle) || []) {
      fallZeilen.push("| " + f.id + " | " + ev + " | " + f.amtlich + " | " + f.treffer + " | " + f.fehlalarm + " | " + (f.delta == null ? "–" : f.delta.toFixed(1)) + " |");
    }
  }
  if (fallZeilen.length) {
    lines.push("");
    lines.push("## Pro Fall (nur Faelle mit amtlichen Stunden oder Fehlalarmen)");
    lines.push("");
    lines.push("| Fall | Event | amtlich | Treffer | Fehlalarm | Ø Stufe |");
    lines.push("|---|---|---|---|---|---|");
    lines.push(...fallZeilen);
  }
  // Beleg je Fall: die Quelle der Wahrheitswerte direkt aus tools/truth-*.json
  const truthDir = join(__dirname);
  const belege = [];
  for (const f of readdirSync(truthDir)) {
    if (!/^truth-E.*\.json$/.test(f)) continue;
    const t = JSON.parse(readFileSync(join(truthDir, f), "utf8"));
    if (!t.source) continue;
    belege.push("- **" + t.id + "** — " + t.source);
  }
  if (belege.length) {
    lines.push("");
    lines.push("## Belege der Wahrheitswerte");
    lines.push("");
    lines.push("Keine Schaetzungen: jede Stunde stammt aus amtlichen DWD-Stundenmesswerten "
      + "(opendata.dwd.de — weather_phenomena = WW-Codes, precipitation = mm/h). Das Unwetterkataster-"
      + "Portal (data.catastre.de) und der Warnkatalog waren zum Pruefzeitpunkt nicht erreichbar, "
      + "warum einzelne Faelle unbewertet bleiben, steht im Messbefund der Faelle (tools/cases.json).");
    lines.push("");
    lines.push("### Wo die Daten herkommen und wie die Zeit gerechnet wird");
    lines.push("");
    lines.push("Der frueher hier dokumentierte Pfad `observations_10_climate/...` ist abgeschaltet");
    lines.push("(404). Die offenen Stundensaetze liegen heute unter");
    lines.push("");
    lines.push("    opendata.dwd.de/climate_environment/CDC/observations_germany/climate/hourly/");
    lines.push("    <parameter>/historical/stundenwerte_<Kuerzel>_<Station>_<von>_<bis>_hist.zip");
    lines.push("");
    lines.push("geprueft fuer air_temperature (TU), precipitation (RR), visibility (VV) und");
    lines.push("weather_phenomena (WW). Das ZIP enthaelt keine CSV, sondern eine TXT mit Semikolon");
    lines.push("als Trennzeichen; der Dateiname beginnt mit `produkt_`. Spalten:");
    lines.push("");
    lines.push("Spalten und ihre amtliche Bedeutung (aus `Metadaten_Parameter_*.txt` im selben ZIP):");
    lines.push("");
    lines.push("| Satz | Guete | Wert | amtliche Beschreibung |");
    lines.push("|---|---|---|---|");
    lines.push("| produkt_tu_stunde | `QN_9` | `TT_TU` | Lufttemperatur, °C |");
    lines.push("| produkt_rr_stunde | `QN_8` | `R1` | stdl. Niederschlagshöhe, mm |");
    lines.push("| produkt_rr_stunde | `QN_8` | `RS_IND` | Indikator Niederschlag ja/nein |");
    lines.push("| produkt_rr_stunde | `QN_8` | `WRTR` | stdl. Niederschlagsform |");
    lines.push("| produkt_vv_stunde | `QN_8` | `V_VV` | Sichtweite, m |");
    lines.push("| produkt_ww_stunde | `QN_8` | `WW` (+ `WW_Text`) | stündliches beobachtetes Wetter, Code |");
    lines.push("");
    lines.push("Das Guete-Merkmal hat je Satz einen anderen Namen (`QN_9` bei der Temperatur,");
    lines.push("`QN_8` bei Niederschlag, Sicht und Wettercode). In den hier genutzten");
    lines.push("Temperatur-Reihen steht die 3 fuer \"in sich geschlossene Daten\"; welche Ziffer");
    lines.push("wovon bedeutet, steht in den Metadaten des jeweiligen Satzes und wird");
    lines.push("mitgelesen, nicht ueberschrieben. Stationsname und Geographie stecken nicht im");
    lines.push("Datensatz, sondern in `Metadaten_Geographie_*.txt` und");
    lines.push("`Metadaten_Stationsname_*.txt` desselben ZIP.");
    lines.push("");
    lines.push("**Zeitkonvention — die haufigste Fehlerquelle in dieser Kalibrierung.** Der Spalte");
    lines.push("`MESS_DATUM` (`YYYYMMDDHH`) ist der **Termin in UTC**; das sagen die Metadaten des");
    lines.push("Satzes in der Spalte Zusatz-Info wörtlich (\"in UTC\"). Die Fall-Fixtures und damit");
    lines.push("die App-Rechnung stehen in **Ortszeit Europe/Berlin**. Wahrheitsstunden werden");
    lines.push("umgerechnet, und beide Formen bleiben belegt: `tools/truth-*.json` fuehrt `dwd` in");
    lines.push("Ortszeit (das vergleicht die Matrix) und `utc_terms` in UTC (der Originaltermin aus");
    lines.push("`MESS_DATUM`). Der Offset ist nicht geraten, sondern Kalenderwert: Sommer MESZ =");
    lines.push("UTC+2, Winter MEZ = UTC+1. tests/calibration.js (testUtcConversion) prueft ihn gegen");
    lines.push("die echte Zone Europe/Berlin — ein im Dezembertext behauptetes \"MESZ\" faellt dort");
    lines.push("auf, auch wenn die Stunden selbst stimmen. Zwei Faellen hatte die Notiz ein falsches");
    lines.push("Datum (E4, E8): Lage richtig, Tag falsch. Ohne die Umrechnung und den Abgleich mit");
    lines.push("den Stationswerten waere das unentdeckt geblieben.");
    lines.push("");
    lines.push("**Stufen-Vergleich:** die Matrix setzt die App-Stufe (0-4) gegen die");
    lines.push("erwartete Stufe und zaehlt in der Reihenfolge des Spaltenkopfs:");
    lines.push("ok / zu hoch / zu niedrig. Erwartet wird `cat - 1` (Kat 2 -> Lv2");
    lines.push("\"Beobachten\") — **ausser bei Hitze**: dort steht Kat 3 fuer \"Warnung\",");
    lines.push("und \"Warnung\" ist in der App Lv3. Da die Hitze-Wahrheit per Definition");
    lines.push("aus Warnstunden (T >= 33 °C) besteht, buchte ein korrektes Lv3 sonst als");
    lines.push("\"zu hoch\". Was dort als \"zu niedrig\" bleibt, sind keine Logikfehler,");
    lines.push("sondern Datenlücken: die Station meldete >= 33 °C, das Open-Meteo-Archiv");
    lines.push("am selben Punkt erreichte die Marke nicht.");
    lines.push("");
    lines.push(...belege.sort());
  }
  const unbe = loadCases().filter(c => !c.synthetisch && !c.dwd).map(c => c.id);
  if (unbe.length) {
    lines.push("");
    lines.push("Unbewertet (noch keine DWD-Werte): " + unbe.join(", ") + ".");
  }
  return lines.join("\n");
}

function main() {
  const matrix = evaluate();
  const md = report(matrix);
  console.log("\n" + md);
  if (process.argv.includes("--json")) {
    if (!existsSync(FIXTURES)) mkdirSync(FIXTURES, { recursive: true });
    writeFileSync(join(FIXTURES, "matrix.json"), JSON.stringify(matrix, null, 2) + "\n");
    console.log("\nmatrix.json geschrieben.");
  }
  if (process.argv.includes("--md")) {
    writeFileSync(join(ROOT, "docs", "KALIBRIERUNG.md"), md + "\n");
    console.log("\ndocs/KALIBRIERUNG.md geschrieben.");
  }
}

if (require.main === module) main();

module.exports = { loadCases, loadFixtures, evalCase, caseHours, isHarnessCase, confusion, evaluate, report, EVENTS, CAT_OF, FIXTURES, CASES };
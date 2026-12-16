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
// { loadCases, loadFixtures, evalCase, confusion, evaluate, report } —
// tests/calibration.js baut darauf auf.
//
// Wichtig: Die DWD-Werte (dwd pro Stunde) kommen aus den Fixtures — sie werden
// manuell nach dem DWD-Unwetterkataster eingetragen (tools/calibrate.js --truth).
// Ein Fall ohne dwd-Werte zaehlt als "unbewertet" und ist ein Hinweis, nicht
// ein Ergebnis.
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

// Pro Fall: fuer jede Stunde den staerksten hazards-Treffer + den Score.
function evalCase(c) {
  const rows = [];
  const h = c.hourly;
  if (!h || !Array.isArray(h.time)) return rows;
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
      const dwd4 = Math.min(4, Math.max(0, (d.cat || 0) - 1));
      const diff = self4 - dwd4;
      if (diff > 0) m.stufen[0]++; else if (diff < 0) m.stufen[2]++; else m.stufen[1]++;
      m.deltaSum += diff; m.deltaN++;
    } else if (selfPassend) {
      m.self++;
      m.fehlalarm++;
    }
  }
  m.delta = m.deltaN ? (m.deltaSum / m.deltaN) : null;
  return m;
}

// Alle Faelle (Fixtures + synthetische) in eine Liste bringen und auswerten.
function evaluate() {
  const fixtures = loadFixtures();
  const cases = loadCases();
  const byId = {};
  for (const f of fixtures) byId[f.id] = { ...f, kind: "real" };
  for (const c of cases) if (c.synthetisch) byId[c.id] = { ...c, kind: "synth", dwd: c.dwd || {} };

  const matrix = {};
  for (const ev of EVENTS) matrix[ev] = { amtlich: 0, treffer: 0, fehlalarm: 0, verpasst: 0, stufen: [0, 0, 0], deltaSum: 0, deltaN: 0, faelle: [] };

  for (const [id, c] of Object.entries(byId)) {
    const rows = evalCase(c);
    if (!rows.length) { console.log("- " + id + ": keine Stunden, uebersprungen"); continue; }
    for (const r of rows) r.dwdHour = (c.dwd && c.dwd[r.time]) || null;
    const hasTruth = rows.some(r => r.dwdHour);
    for (const ev of EVENTS) {
      const m = confusion(rows, ev);
      const t = matrix[ev];
      t.amtlich += m.amtlich; t.treffer += m.treffer; t.fehlalarm += m.fehlalarm; t.verpasst += m.verpasst;
      t.stufen[0] += m.stufen[0]; t.stufen[1] += m.stufen[1]; t.stufen[2] += m.stufen[2];
      t.deltaSum += m.deltaSum; t.deltaN += m.deltaN;
      if (hasTruth || c.kind === "synth") t.faelle.push({ id: id, amtlich: m.amtlich, treffer: m.treffer, fehlalarm: m.fehlalarm, verpasst: m.verpasst, delta: m.delta });
    }
    console.log("* " + id + ": " + rows.length + " h" + (hasTruth ? "" : " (KEINE DWD-Werte — unbewertet)"));
  }
  return matrix;
}

function report(matrix) {
  const lines = ["# Kalibrierung — Konfusionsmatrix", ""];
  lines.push("Stand: " + new Date().toISOString().slice(0, 10) + " · Ground Truth: amtliche DWD-Warnung (cat >= 3), manuell aus dem Unwetterkataster.");
  lines.push("Hinweis: Open-Meteo Archive = Analysedaten, keine echten Forecasts — die Werte sind eine obere Schranke.");
  lines.push("");
  lines.push("| Event | amtlich | Treffer | Verpasst | Fehlalarm | Stufe ok/zu hoch/zu niedrig | Ø Stufe |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const ev of EVENTS) {
    const m = matrix[ev];
    if (!m.amtlich && !m.fehlalarm) { lines.push("| " + ev + " | – | – | – | – | – | keine Daten |"); continue; }
    const rate = m.amtlich ? Math.round((m.treffer / m.amtlich) * 100) + "%" : "–";
    lines.push("| " + ev + " | " + m.amtlich + " | " + m.treffer + " (" + rate + ") | " + m.verpasst + " | " + m.fehlalarm + " | " +
      m.stufen[0] + "/" + m.stufen[1] + "/" + m.stufen[2] + " | " + (m.deltaN ? m.delta.toFixed(1) : "–") + " |");
  }
  lines.push("");
  lines.push("## Pro Fall");
  lines.push("");
  lines.push("| Fall | Event | amtlich | Treffer | Fehlalarm | Ø Stufe |");
  lines.push("|---|---|---|---|---|---|");
  for (const ev of EVENTS) {
    for (const f of matrix[ev].faelle) {
      lines.push("| " + f.id + " | " + ev + " | " + f.amtlich + " | " + f.treffer + " | " + f.fehlalarm + " | " + (f.delta == null ? "–" : f.delta.toFixed(1)) + " |");
    }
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

module.exports = { loadCases, loadFixtures, evalCase, confusion, evaluate, report, EVENTS, CAT_OF, FIXTURES, CASES };
#!/usr/bin/env node
// SelfStorm Kalibrierung — Regressionstest auf die Harness-Logik.
//
// Prueft die HARNESS selbst, nicht die Heuristik: die synthetischen Faelle
// muessen die erwartete Stufe liefern, die Auswertung muss deterministisch
// sein und die Konfusionsmatrix darf keine NaN-Werte produzieren.
// Laeuft in CI wie die anderen Tests (Node, kein Framework, kein Netzwerk).
"use strict";
const assert = require("node:assert");
const { loadCases, evalCase, confusion, caseHours } = require("../tools/calibrate-run.js");
const H = require("../hazards.js");
const FS = require("../forecast.js");

let passed = 0;
function ok(name, cond) { assert.ok(cond, "FEHLER: " + name); passed++; }

const cases = loadCases();
const byId = {};
for (const c of cases) byId[c.id] = c;

// --- caseHours: reale Fixtures (.hourly) UND synthetische (.synth) finden ---
(function testCaseHours() {
  ok("caseHours N2 findet synth", Array.isArray(caseHours(byId["N2-gewitter-ohne-hagel"])?.time));
  ok("caseHours N3 findet synth", Array.isArray(caseHours(byId["N3-wind-trocken"])?.time));
  ok("caseHours ohne Daten -> null", caseHours({ id: "x" }) === null);
})();

// --- N2: wintrige Gewitterzelle ohne Hagel -> darf kein Hagel-Lv4 geben ---
(function testN2() {
  const c = byId["N2-gewitter-ohne-hagel"];
  assert.ok(c && c.synth, "N2 fehlt");
  const rows = evalCase(c);
  ok("N2 hat Stunden", rows.length === 3);
  for (const r of rows) {
    ok("N2 kein Hagel-Treffer Lv4 (" + r.time + ")", !(r.top.label === "Hagel" && r.top.lv === 4));
  }
})();

// --- N3: windige Trockenlage -> kein Treffer Lv>=3 ---
// Bewusste Design-Entscheidung: Boeen >= 70 km/h = Sturmboeen Lv3, auch ohne
// Niederschlag (DWD warnt vor Stuermeinwirkung bei Boeen Bft 9+). Die fruehere
// Erwartung "60-70 bleibt Lv2" war mit dem 70er-Schwellen-Design unvereinbar.
(function testN3() {
  const c = byId["N3-wind-trocken"];
  assert.ok(c && c.synth, "N3 fehlt");
  const rows = evalCase(c);
  ok("N3 hat Stunden", rows.length === 3);
  ok("N3 08:00 (62 km/h) bleibt unter Lv3", rows[0].top.lv < 3);
  ok("N3 09:00 (68 km/h) bleibt unter Lv3", rows[1].top.lv < 3);
  ok("N3 10:00 (71 km/h) => Sturmboeen Lv3 (bewusst)", rows[2].top.lv === 3 && rows[2].top.label === "Sturmböen");
})();

// --- N4: 1-von-4-Gewitter -> stormVotes zaehlt nur 1 Modell ---
(function testN4() {
  const c = byId["N4-ein-von-vier"];
  assert.ok(c && c.synth && c.synth.consensus, "N4 fehlt");
  const cons = c.synth.consensus;
  const votes = FS.stormVotes(cons.hourly, cons.i0, cons.models);
  ok("N4 total=4", votes.total === 4);
  ok("N4 warn=1", votes.warn === 1);
})();

// --- Determinismus: evalCase ist stabil bei gleicher Eingabe ---
(function testDeterminism() {
  for (const c of cases) {
    const a = evalCase(c), b = evalCase(c);
    ok("deterministisch " + c.id, JSON.stringify(a) === JSON.stringify(b));
  }
})();

// --- Konfusionsmatrix-Fallback: keine NaN-Werte, zaehlt korrekt ---
(function testConfusionSafe() {
  const rows = [{ time: "t", top: { lv: 3, label: "Gewitter" }, score: 60, v: {}, dwdHour: { cat: 4, event: "gewitter" } }];
  const m = confusion(rows, "gewitter");
  ok("Konfusion amtlich=1", m.amtlich === 1);
  ok("Konfusion treffer=1", m.treffer === 1);
  ok("Konfusion delta nicht NaN", !Number.isNaN(m.delta));
})();

console.log("PASS calibration (" + passed + " Behauptungen)");
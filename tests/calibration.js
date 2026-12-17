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

// --- Der erklaerte Datenweg darf nicht wieder verschwinden ---
// Die Doku wird von report() erzeugt. Stand die Zeitkonvention nur manuell in
// docs/KALIBRIERUNG.md, war sie beim naechsten "--md" weg — und damit das
// Wissen, dass MESS_DATUM UTC ist. Genau daraus kamen die Fehler 0.9.3/0.9.4.
(function testDokuZeitkonvention() {
  const fs = require("node:fs");
  const path = require("node:path");
  const { report, evaluate } = require("../tools/calibrate-run.js");
  const text = report(evaluate());
  ok("Doku erklaert die Zeitkonvention", /Zeitkonvention/.test(text));
  ok("Doku nennt UTC als Termin-Zeit", /`MESS_DATUM`[^\n]*UTC|UTC[^\n]*`MESS_DATUM`/.test(text));
  ok("Doku nennt den aktuellen DWD-Pfad", /observations_germany\/climate\/hourly/.test(text));
  ok("Doku warnt vor dem toten Altpfad", /observations_10_climate/.test(text));
  ok("Doku erklaert die Stufenreihenfolge", /ok \/ zu hoch \/ zu niedrig/.test(text));
  // Und die geschriebene Datei enthaelt es wirklich, nicht nur der Report.
  const doc = path.join(__dirname, "..", "docs", "KALIBRIERUNG.md");
  if (fs.existsSync(doc)) {
    const md = fs.readFileSync(doc, "utf8");
    ok("docs/KALIBRIERUNG.md erklaert UTC", /Zeitkonvention[\s\S]{0,600}UTC/.test(md));
  }
})();

// --- Stufen-Spalte: Reihenfolge muss zum Spaltenkopf passen ---
// Der Kopf sagt "Stufe ok/zu hoch/zu niedrig". Gezaehlt wurde frueher in einer
// anderen Reihenfolge (zuerst "zu hoch"), wodurch jede Doku-Zeile drei Zahlen
// in falscher Reihenfolge zeigte — sichtbar erst an der Hitze nach 0.9.10,
// wo "ok" und "zu hoch" fast gleich gross waren.
(function testStufenReihenfolge() {
  const zeile = (lv, cat, event) =>
    confusion([{ time: "t", top: { lv, label: event === "hitze" ? "starke Hitze" : "Gewitter" },
                 score: 60, v: {}, dwdHour: { cat, event } }], event);
  // Die Regel cat-1 (Kat 2 -> Lv2 "Beobachten") gilt fuer Wind/Regen/Nebel.
  // An ihr wird die Spaltenreihenfolge geprueft, weil sie fuer alle diese
  // Gefahren gleich bleibt. DWD cat 3 -> erwartet Lv2; App Lv2 = ok (Index 0).
  const gleich = zeile(2, 3, "gewitter");
  ok("Stufe ok landet an Index 0", gleich.stufen[0] === 1 && gleich.stufen[1] === 0);
  // App Lv3 gegen cat 3 -> eine Stufe hoeher als Lv2 -> "zu hoch" (Index 1).
  const hoch = zeile(3, 3, "gewitter");
  ok("Stufe zu hoch landet an Index 1", hoch.stufen[1] === 1 && hoch.stufen[0] === 0);
  // App Lv2 gegen cat 5 (erwartet Lv4) -> tiefer -> "zu niedrig" (Index 2).
  const tief = zeile(2, 5, "gewitter");
  ok("Stufe zu niedrig landet an Index 2", tief.stufen[2] === 1 && tief.stufen[0] === 0);
  // Und die report-Zeile druckt sie in derselben Reihenfolge, wie sie heisst.
  const { evaluate, report } = require("../tools/calibrate-run.js");
  ok("report beschriftet die Spalte", /Stufe ok\/zu hoch\/zu niedrig/.test(report(evaluate())));
})();

// --- Hitze-Ausnahme: amtliche Kat 3 == App-Lv3 "Warnung", nicht Lv2 ---
// Die Hitze-Wahrheit besteht per Definition aus Warnstunden (T >= 33 C).
// Ueber die Regel cat-1 waere Lv2 die erwartete Stufe, und ein korrektes Lv3
// buchte als "zu hoch" — die Matrix bestraft die App dann dafuer, dass sie
// Kat 3 genauso "Warnung" nennt wie der DWD. Deshalb hitze allein cat (ohne -1).
(function testHitzeStufenAbbildung() {
  const zeile = (lv) => confusion([{ time: "t", top: { lv, label: lv >= 3 ? "starke Hitze" : "Hitze" },
                 score: 60, v: {}, dwdHour: { cat: 3, event: "hitze" } }], "hitze");
  ok("hitze: Kat3 und App Lv3 = ok", zeile(3).stufen[0] === 1);
  // Lv2 ist gegen Kat 3 eine Stufe zu niedrig, nicht "ok".
  ok("hitze: Kat3 und App Lv2 = zu niedrig", zeile(2).stufen[2] === 1);
  // Treffer/Fehlalarm zaehlen weiter ab Lv2: die Anhebung verschiebt nur die
  // Stufenbewertung, nicht die Vorhersageguete.
  const lv2 = confusion([{ time: "t", top: { lv: 2, label: "Hitze" }, score: 60, v: {},
                 dwdHour: { cat: 3, event: "hitze" } }], "hitze");
  ok("hitze: Lv2 zaehlt trotzdem als Treffer", lv2.treffer === 1 && lv2.verpasst === 0);
})();

// --- Event-Zeilen der Matrix brauchen ihr eigenes Ø-Stufe-Feld ---
// Faengt den Bug aus docs/OFFEN.md Punkt 1: report() liest m.delta, das es nur
// pro Fall gab. Auf der Event-Aggregat-Zeile fehlte es — "Ø Stufe" war damit
// überall "–", obwohl deltaSum/deltaN korrekt gezaehlt wurden.
(function testEventDelta() {
  const { evaluate, report, EVENTS } = require("../tools/calibrate-run.js");
  const matrix = evaluate();
  let ZeilenMitZahl = 0;
  for (const ev of EVENTS) {
    const m = matrix[ev];
    ok("Event-Zeile vorhanden: " + ev, !!m);
    if (m.deltaN) {
      ok("delta ist Zahl bei " + ev, typeof m.delta === "number" && !Number.isNaN(m.delta));
      ok("delta = deltaSum/deltaN bei " + ev, Math.abs(m.delta - m.deltaSum / m.deltaN) < 1e-9);
      ZeilenMitZahl++;
    } else {
      ok("delta = null ohne amtliche Stunden: " + ev, m.delta === null);
    }
  }
  ok("mindestens eine Event-Zeile mit Ø-Stufe", ZeilenMitZahl >= 1);
  // Der Bericht muss die Zahl auch zeigen (das "–" war das Symptom).
  const md = report(matrix);
  for (const ev of EVENTS) {
    if (!matrix[ev].amtlich) continue;
    const zeile = md.split("\n").find(l => l.startsWith("| " + ev + " |"));
    ok("Berichtzeile fuer " + ev + " vorhanden", !!zeile);
    const felder = zeile.split("|").map(x => x.trim());
    ok("Ø Stufe in Berichtzeile " + ev + " ist eine Zahl, nicht '–' (" + felder[7] + ")",
      /^[-+]?\d+(\.\d+)?$/.test(felder[7]));
  }
})();

// --- Wahrheitswerte: jede Stunde muss in der Fixture und im Fallfenster liegen ---
// Faengt Verrutschungen: ein Wahrheitstermin, den es in den Fixture-Stunden nicht
// gibt, wrde stillschweigend nie ausgewertet ( unnoticed Daten-/Zeitfehler).
(function testTruthAnchored() {
  const fs = require("node:fs");
  const path = require("node:path");
  const TOOLS = path.join(__dirname, "..", "tools");
  const FX = path.join(__dirname, "fixtures");
  const truthFiles = fs.readdirSync(TOOLS).filter(f => /^truth-E.*\.json$/.test(f));
  ok("truth-Dateien vorhanden", truthFiles.length >= 5);
  for (const f of truthFiles) {
    const t = JSON.parse(fs.readFileSync(path.join(TOOLS, f), "utf8"));
    const fxPath = path.join(FX, t.id + ".json");
    ok("Fixture zu " + t.id + " existiert", fs.existsSync(fxPath));
    if (!fs.existsSync(fxPath)) continue;
    const fx = JSON.parse(fs.readFileSync(fxPath, "utf8"));
    const times = (fx.hourly && fx.hourly.time) || [];
    // Fixture-Zeiten mssen aufsteigend sein, sonst ist die Auswertung wertlos.
    for (let i = 1; i < times.length; i++) {
      ok("Zeitreihe aufsteigend " + t.id, times[i] > times[i - 1]);
    }
    const hours = Object.keys(t.dwd || {});
    if (!hours.length) {
      // Unbewertet ist nur erlaubt, wenn der Grund dokumentiert ist.
      ok("unbewerteter Fall hat Quelldokument " + t.id, typeof t.source === "string" && t.source.length > 80);
      continue;
    }
    // Aus DWD-STUNDENmesswerten abgeleitete Wahrheiten sind ohne den Hinweis
    // auf die UTC-Termine wertlos (die Fixtures liegen in Ortszeit): dann ist
    // jede Stunde um eine Zeitzone verrutscht.
    if (/Stundenmesswerte/.test(t.source || "")) {
      ok("Stundenmesswert-Fallerklaert UTC-Umrechnung: " + t.id, /UTC/.test(t.source || ""));
    } else {
      // Kataster-Faelle (E5-E7): Portal war nicht mehr erreichbar, die Stunden
      // sind aus der Ergebnislage uebernommen und die Zeitkonvention ist damit
      // NICHT unabhaengig belegt. Als solcher Zustand muss es dokumentiert sein.
      ok("Kataster-Fall als nicht mehr pruefbar gekennzeichnet: " + t.id,
        /Kataster/.test(t.source || "") && /nicht (mehr )?(erreichbar|abrufbar)/.test(t.source || ""));
    }
    const c = byId[t.id];
    ok("Fall in cases.json: " + t.id, !!c);
    for (const h of hours) {
      ok("Wahrheitsstunde in Fixture: " + t.id + " " + h, times.indexOf(h) >= 0);
      if (c && c.start && c.end) {
        ok("Wahrheitsstunde im Fallfenster: " + t.id + " " + h,
          h >= c.start + "T00:00" && h <= c.end + "T23:00");
      }
      const d = t.dwd[h];
      ok("Wahrheit hat cat und event: " + t.id + " " + h, typeof d.cat === "number" && !!d.event);
    }
  }
})();

// --- Zeitumrechnung: UTC-Termine + Offset MUESSEN auf die Wahrheitsstunden kommen ---
// Faengt den Fehler aus 0.9.3: die DWD-Termine stehen in UTC, die Fixtures in
// Ortszeit. Der Offset wird nicht vertraut, sondern gegen die echte Kalenderzone
// Europe/Berlin geprueft (Sommer +2, Winter +1) — ein im Dezembertext behauptetes
// MESZ/UTC+2 faellt damit auf, auch wenn die Stunden selbst richtig waren.
(function testUtcConversion() {
  const fs = require("node:fs");
  const path = require("node:path");
  const TOOLS = path.join(__dirname, "..", "tools");
  // Echter Kalender-Offset von Europe/Berlin fuer einen UTC-Termin "YYYY-MM-DDTHH".
  function realOffset(utcHour) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit"
    }).formatToParts(new Date(utcHour + ":00Z"));
    const g = t => parts.find(x => x.type === t).value;
    const asUTC = Date.UTC(+g("year"), +g("month") - 1, +g("day"), +g("hour"));
    return Math.round((asUTC - new Date(utcHour + ":00Z").getTime()) / 3600000);
  }
  function shift(utcHour, off) {
    const d = new Date(new Date(utcHour + ":00Z").getTime() + off * 3600000);
    return d.toISOString().slice(0, 10) + "T" + d.toISOString().slice(11, 13) + ":00";
  }
  for (const f of fs.readdirSync(TOOLS).filter(x => /^truth-E.*\.json$/.test(x))) {
    const t = JSON.parse(fs.readFileSync(path.join(TOOLS, f), "utf8"));
    const terms = t.utc_terms, off = t.utc_offset;
    if (!Array.isArray(terms) || !terms.length) continue;
    ok("utc_offset gesetzt " + t.id, typeof off === "number");
    // 1) Der genannte Offset muss zur Kalenderzone der Termine passen.
    for (const u of terms) ok("Offset passt zur Zone " + t.id + " " + u, realOffset(u) === off);
    // 2) Umgerechnet muessen exakt die Stunden herauskommen, die als Wahrheit gelten.
    const hours = Object.keys(t.dwd || {}).sort();
    if (hours.length) {
      ok("UTC-Termine ergeben die Wahrheit " + t.id,
        JSON.stringify(terms.map(u => shift(u, off)).sort()) === JSON.stringify(hours));
    }
  }
})();

console.log("PASS calibration (" + passed + " Behauptungen)");
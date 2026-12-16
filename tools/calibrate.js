#!/usr/bin/env node
// SelfStorm Kalibrierung — Schritt 1: Fall-Daten holen.
//
// Laedt fuer jeden Fall in tools/cases.json die stuendlichen Open-Meteo-Daten
// (Archive-API, Analysedaten — keylos) und schreibt sie nach
// tests/fixtures/<fall-id>.json. Die amtliche DWD-Warnung (cat + event pro
// Stunde) kommt NICHT von Open-Meteo und wird mit --truth nachgetragen
// (Quelle: DWD-Unwetterkataster / warnung.bund.de-Archiv) — ohne sie sagt
// die Konfusionsmatrix in calibrate-run.js nichts aus.
//
// Nutzung:
//   node tools/calibrate.js                    # alle realen Faelle laden
//   node tools/calibrate.js E3-starkregen-2021 # nur dieser Fall
//   node tools/calibrate.js --truth tools/truth-E3.json
//   node tools/calibrate.js --list
//
// Synthetische Faelle (N2-N4, Feld "synth") haben keine Live-Daten; ihre
// Stunden stehen in tools/cases.json und werden von calibrate-run.js direkt
// aus der Fall-Definition gelesen.
"use strict";
const { readFileSync, writeFileSync, mkdirSync, existsSync } = require("node:fs");
const { join } = require("node:path");

const ROOT = join(__dirname, "..");
const CASES = join(ROOT, "tools", "cases.json");
const FIXTURES = join(ROOT, "tests", "fixtures");
const HOURLY = [
  "weather_code", "cape", "wind_gusts_10m", "precipitation",
  "temperature_2m", "snowfall", "visibility"
].join(",");
const BASE = "https://archive-api.open-meteo.com/v1/archive";

function loadCases() {
  const raw = JSON.parse(readFileSync(CASES, "utf8"));
  return Array.isArray(raw) ? raw : (raw.cases || []);
}

function applyTruth(file) {
  const t = JSON.parse(readFileSync(file, "utf8"));
  const id = t.id;
  if (!id) throw new Error("Kein 'id'-Feld in " + file);
  const fx = join(FIXTURES, id + ".json");
  if (!existsSync(fx)) throw new Error("Keine Fixture fuer " + id + " — zuerst Daten laden.");
  const obj = JSON.parse(readFileSync(fx, "utf8"));
  obj.dwd = t.dwd || {};
  obj.truth_source = t.source || "manuell (DWD-Unwetterkataster)";
  writeFileSync(fx, JSON.stringify(obj, null, 2) + "\n");
  console.log("Wahrheitswerte geschrieben: " + fx + " (" + Object.keys(obj.dwd).length + " Stunden)");
}

async function fetchHourly(c) {
  const url = BASE + "?latitude=" + c.lat + "&longitude=" + c.lon +
    "&start_date=" + c.start + "&end_date=" + c.end +
    "&hourly=" + HOURLY + "&timezone=Europe%2FBerlin";
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status + " fuer " + c.id);
  return res.json();
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--list")) {
    for (const c of loadCases()) {
      const tag = c.synthetisch ? " [synth]" : "";
      console.log(c.id + tag + "\t" + (c.ort || "") + "\t" + c.start + "…" + (c.end || ""));
    }
    return;
  }
  let truthFile = null, only = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--truth") truthFile = args[++i];
    else if (args[i][0] !== "-") only = args[i];
  }
  if (truthFile) { applyTruth(truthFile); return; }

  const cases = loadCases().filter(c => !only || c.id === only);
  if (!cases.length) { console.error("Kein Fall gefunden."); process.exit(1); }
  if (!existsSync(FIXTURES)) mkdirSync(FIXTURES, { recursive: true });

  let ok = 0, skip = 0, fail = 0;
  for (const c of cases) {
    if (only && c.id !== only) continue;
    if (c.synthetisch) { skip++; console.log("- " + c.id + ": synthetisch, uebersprungen"); continue; }
    process.stdout.write("* " + c.id + " … ");
    try {
      const data = await fetchHourly(c);
      const h = data.hourly;
      if (!h || !Array.isArray(h.time)) throw new Error("hourly.time fehlt");
      const fx = {
        id: c.id, beschreibung: c.beschreibung || "", ort: c.ort || "",
        lat: c.lat, lon: c.lon, start: c.start, end: c.end,
        dwd: {},                       // via --truth nachtragen
        source: "open-meteo-archive (Analysedaten)",
        hourly: {
          time: h.time, weather_code: h.weather_code, cape: h.cape,
          wind_gusts_10m: h.wind_gusts_10m, precipitation: h.precipitation,
          temperature_2m: h.temperature_2m, snowfall: h.snowfall,
          visibility: h.visibility
        }
      };
      writeFileSync(join(FIXTURES, c.id + ".json"), JSON.stringify(fx, null, 2) + "\n");
      console.log("OK (" + h.time.length + " h)");
      ok++;
    } catch (e) {
      console.log("FEHLER: " + e.message);
      fail++;
    }
  }
  console.log("\nFixtures: " + ok + " geladen, " + skip + " uebersprungen (synthetisch), " + fail + " fehlgeschlagen.");
  console.log("Naechster Schritt: DWD-Wahrheitswerte eintragen, dann:");
  console.log("  node tools/calibrate-run.js");
}

main().catch(e => { console.error(e); process.exit(1); });
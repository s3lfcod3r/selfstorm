#!/usr/bin/env node
// Kalibrierungs-Helfer: zeigt die vom Open-Meteo-Archiv (ERA5-Analysedaten)
// gesehenen Extremwerte pro Fall und die Stunden ab einer Schwelle.
// Dienstklar: DWD-Wahrheitswerte (tools/truth-*.json) muessen gegen das
// Kataster geprueft werden — dieser Viewer zeigt nur die Messseite.
"use strict";
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const FIX = join(__dirname, "..", "tests", "fixtures");

const want = process.argv.slice(2).filter(a => a[0] !== "-");
for (const f of readdirSync(FIX)) {
  if (!f.endsWith(".json") || f === "matrix.json") continue;
  if (want.length && !want.some(w => f.startsWith(w))) continue;
  const fx = JSON.parse(readFileSync(join(FIX, f), "utf8"));
  const h = fx.hourly;
  const stats = {};
  for (const k of ["cape", "wind_gusts_10m", "precipitation", "temperature_2m", "snowfall", "visibility"]) {
    const arr = (h[k] || []).filter(v => v != null);
    if (!arr.length) { stats[k] = "n/a"; continue; }
    const max = Math.max(...arr), min = Math.min(...arr);
    stats[k] = (k === "wind_gusts_10m" || k === "cape") ? Math.round(max) : max;
    if (k === "temperature_2m") stats[k] = "min " + min + " / max " + max;
    if (k === "visibility") stats[k] = "min " + Math.round(min) + " m";
    if (k === "precipitation") stats[k] = "max " + max.toFixed(1) + " mm/h";
  }
  const top = (key, th) => h.time.map((t, i) => [t, h[key][i]]).filter(x => x[1] != null && x[1] >= th).slice(0, 8);
  console.log("== " + fx.id + " (" + (fx.ort || "") + ")");
  console.log(JSON.stringify(stats));
  const gusts = top("wind_gusts_10m", 55);
  if (gusts.length) console.log("  Böen>=55: " + JSON.stringify(gusts));
  const prs = top("precipitation", 10);
  if (prs.length) console.log("  pr>=10: " + JSON.stringify(prs));
  const cape = top("cape", 800);
  if (cape.length) console.log("  CAPE>=800: " + JSON.stringify(cape.slice(0, 6)));
  const temp = top("temperature_2m", 30);
  if (temp.length) console.log("  T>=30: " + temp.length + " h, max " + Math.max(...temp.map(x => x[1])));
  const vis = h.time.map((t, i) => [t, h.visibility[i]]).filter(x => x[1] > 0 && x[1] < 1000).slice(0, 8);
  if (vis.length) console.log("  Sicht<1000m: " + JSON.stringify(vis));
  const codes = {};
  h.weather_code.forEach(c => { if (c >= 51) codes[c] = (codes[c] || 0) + 1; });
  if (Object.keys(codes).length) console.log("  Wettercodes>=51: " + JSON.stringify(codes));
  console.log("");
}
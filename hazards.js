// SelfStorm Gefahren-Heuristik — EINE Quelle für Webseite (index.html) und
// Karten-Vorrechner (map/build-grid.mjs).
// Klassisches Script ohne Build-Schritt: im Browser als window.SelfStormHazards,
// in Node per `import H from "../hazards.js"` (CommonJS-Export).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else {
    root.SelfStormHazards = api;
    // Test-Sandboxes mit eigenem window-Objekt (window !== globalThis):
    // Konsumenten wie app.js lesen window.SelfStormHazards — ohne diese Zeile
    // waere es dort undefined. Im echten Browser ist window === root.
    if (typeof window !== "undefined" && window) window.SelfStormHazards = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const HAZ_ADVICE = {
    "Hagel": "Auto möglichst unterstellen oder schützen.",
    "Gewitter": "Bei Gewitter drinnen bleiben, Loses draußen sichern.",
    "Hagel möglich": "Kräftige Gewitter, Hagel möglich — Auto lieber unterstellen.",
    "Gewitter möglich": "Einzelne Gewitter möglich.",
    "Orkanböen": "Sturmgefahr — Loses sichern, Bäume/Gerüste meiden.",
    "Sturmböen": "Loses draußen sichern, im Wald aufpassen.",
    "Windböen": "Vereinzelt kräftige Böen.",
    "Starkregen": "Überflutung und Aquaplaning möglich.",
    "kräftiger Regen": "Zeitweise kräftiger Regen.",
    "starke Hitze": "Große Hitze — viel trinken, Mittagssonne meiden.",
    "Hitze": "Warm — viel trinken, Schatten suchen.",
    "Glatteis": "Glatteis durch gefrierenden Regen — sehr vorsichtig fahren und gehen.",
    "Glättegefahr": "Rutschgefahr durch Glätte.",
    "strenger Frost": "Strenger Frost — Frostschutz beachten.",
    "Frost": "Frost — Glätte und Kälte möglich.",
    "starker Schneefall": "Starker Schneefall — Behinderungen und Glätte.",
    "Schneefall": "Schneefall — mögliche Glätte.",
    "dichter Nebel": "Dichter Nebel — sehr schlechte Sicht im Verkehr.",
    "Nebel": "Nebel — schlechte Sicht."
  };

  // Kategorien für die Karte: 1 Gewitter/Hagel, 2 Sturm, 3 Starkregen, 4 Hitze, 5 Frost/Glätte, 6 Schnee, 7 Nebel
  const HAZ_CAT = {
    "Hagel": 1, "Gewitter": 1, "Hagel möglich": 1, "Gewitter möglich": 1,
    "Orkanböen": 2, "Sturmböen": 2, "Windböen": 2,
    "Starkregen": 3, "kräftiger Regen": 3,
    "starke Hitze": 4, "Hitze": 4,
    "Glatteis": 5, "Glättegefahr": 5, "strenger Frost": 5, "Frost": 5,
    "starker Schneefall": 6, "Schneefall": 6,
    "dichter Nebel": 7, "Nebel": 7
  };

  const num = v => (v == null || Number.isNaN(v)) ? 0 : v;

  // Alle Treffer einer Stunde als [Level, Label] in fester Reihenfolge (Level 2–4).
  // `temp` darf null/NaN sein (fehlende Temperatur) — alle temperaturbasierten
  // Regeln werden dann übersprungen statt fälschlich 0 °C anzunehmen.
  function hazardHits(code, cape, gust, pr, temp, snow, vis) {
    const hits = [];
    const t = (temp == null || Number.isNaN(temp)) ? null : temp;
    if (code === 96 || code === 99) hits.push([4, "Hagel"]);
    else if (code === 95) hits.push([cape >= 1500 ? 4 : 3, "Gewitter"]);
    if (cape >= 1200) hits.push([3, "Hagel möglich"]); else if (cape >= 800) hits.push([2, "Gewitter möglich"]);
    if (gust >= 90) hits.push([4, "Orkanböen"]); else if (gust >= 70) hits.push([3, "Sturmböen"]); else if (gust >= 55) hits.push([2, "Windböen"]);
    if (pr >= 15) hits.push([3, "Starkregen"]); else if (pr >= 5) hits.push([2, "kräftiger Regen"]);
    if (t != null) {
      // Stufe 3 ab 33 C — dieselbe Marke, die die Kalibrierung als amtliche
      // Hitze-Warnung zaehlt (E7/E8/E11, DWD-Stundenmesswerte). Vorher 36 C:
      // da meldete die App "starke Hitze" spaeter als der DWD "Warnung".
      // Stufe 2 bleibt bei 30 C — "warm, viel trinken" ist ab dort sinnvoll,
      // auch wenn der DWD bei 30 C noch keine Warnung herausgibt.
      if (t >= 33) hits.push([3, "starke Hitze"]); else if (t >= 30) hits.push([2, "Hitze"]);
    }
    // Glatteis am Wettercode (gefrierender Regen) — unabhängig von der Temperatur.
    // Glättegefahr nur bei bekannter Temperatur knapp über/unter null mit Niederschlag.
    if (code === 66 || code === 67) hits.push([3, "Glatteis"]); else if (t != null && t <= 1 && t >= -3 && pr >= 0.1) hits.push([2, "Glättegefahr"]);
    if (t != null) {
      if (t <= -10) hits.push([3, "strenger Frost"]); else if (t <= -5) hits.push([2, "Frost"]);
    }
    // Lv3 "starker Schneefall" braucht eine Menge als Beleg. Der Wettercode
    // 75/86 allein reicht nicht: er erscheint auch fuer 1 cm/h — gemessen in
    // E5 (Orkan Paul) code 75 bei 1,05 cm/h und +2,5 °C, also Matsch. Eine
    // Stufe "Warnung" daraus waer eine Behauptung ohne Daten, dieselbe
    // Fehlerklasse wie "fehlende Temperatur zaehlt als 0 °C".
    if (snow >= 5) hits.push([3, "starker Schneefall"]);
    else if (snow >= 1 || code === 71 || code === 73 || code === 75 || code === 85 || code === 86) hits.push([2, "Schneefall"]);
    if (vis > 0 && vis < 200) hits.push([3, "dichter Nebel"]); else if (vis > 0 && vis < 1000) hits.push([2, "Nebel"]); else if (vis <= 0 && (code === 45 || code === 48)) hits.push([2, "Nebel"]);
    return hits;
  }

  // Stärkster Treffer (bei Gleichstand der zuerst gefundene) → { lv, label, cat, hits }
  // Sortiert `hits` absichtlich in place (absteigend nach Level) — die Reihenfolge
  // der Tags/Chips hängt davon ab.
  function topHazard(hits) {
    if (!hits.length) return { lv: 0, label: "", cat: 0, hits };
    const top = hits.sort((a, b) => b[0] - a[0])[0];
    return { lv: top[0], label: top[1], cat: HAZ_CAT[top[1]], hits };
  }

  // Bereinigte Werte der Stunde i aus einem Open-Meteo-`hourly`-Block.
  // Temperatur bleibt null, wenn sie fehlt (hazardHits überspringt dann
  // Hitze/Frost/Glättegefahr statt 0 °C zu unterstellen).
  function hourValues(h, i) {
    return {
      code: h.weather_code[i], cape: num(h.cape[i]), gust: num(h.wind_gusts_10m[i]),
      pr: num(h.precipitation[i]),
      temp: h.temperature_2m ? h.temperature_2m[i] : null,
      snow: num(h.snowfall && h.snowfall[i]), vis: num(h.visibility && h.visibility[i])
    };
  }

  function hourHazard(h, i) {
    const v = hourValues(h, i);
    return topHazard(hazardHits(v.code, v.cape, v.gust, v.pr, v.temp, v.snow, v.vis));
  }

  // Grundanalyse einer Vorhersage: Ereignisse ab Level 2, Höhepunkt, alle Treffer-Labels
  function analyze(fc) {
    const h = fc.hourly, t = h.time, out = { events: [], peak: 0, peakTime: null, peakLabel: "", tags: new Set() };
    for (let i = 0; i < t.length; i++) {
      const r = hourHazard(h, i);
      if (!r.lv) continue;
      if (r.lv >= 2) { out.events.push({ time: t[i], lv: r.lv, label: r.label }); r.hits.forEach(x => out.tags.add(x[1])); }
      if (r.lv > out.peak) { out.peak = r.lv; out.peakTime = t[i]; out.peakLabel = r.label; }
    }
    return out;
  }

  return { HAZ_ADVICE, HAZ_CAT, num, hazardHits, topHazard, hourValues, hourHazard, analyze };
});

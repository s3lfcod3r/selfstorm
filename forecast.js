// SelfStorm Rechen-Kern — die reine Logik hinter den Ampeln.
// Enthaelt alles, was ohne Browser und ohne Netzwerk rechnet: Risiko-Score,
// 24-Stunden-Fenster, amtliche DWD-Warnungen einrechnen, Modell-Konsens und die
// Normalisierung der DWD-Meldungen.
// Kein DOM, kein fetch(), kein Date.now(): jede Funktion nimmt alles als Argument
// und ist deshalb in Node getestet (tests/forecast.cjs).
// Browser: window.SelfStormForecast  ·  Node: require("./forecast.js")
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SelfStormForecast = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Amtliche DWD-Stufe -> interne Ampelstufe (2 = Beobachten .. 4 = Unwetter)
  const DWD_LV = { minor: 2, moderate: 3, severe: 4, extreme: 4 };
  const SEV_OK = ["minor", "moderate", "severe", "extreme"];

  // Die Ampel selbst: je Stufe EIN Wort und EINE Farbe. Beide Seiten der App
  // (index.html/app.js und map/dekarte.js) lesen das hier, damit "Warnung"
  // nicht an sechs Stellen definiert wird. Die Farbe steckt zusaetzlich als
  // --self-lv-* in tokens.css; tests/forecast.cjs prueft, dass beides gleich ist.
  const LVWORD = ["Ruhig", "Ruhig", "Beobachten", "Warnung", "Unwetter"];
  const LV_COL = { 0: "#3fb56b", 1: "#3fb56b", 2: "#f4c534", 3: "#f5892f", 4: "#e5484d" };

  // Score (0..100) -> Ampelstufe, ohne Peak-Information. Dieselben Schwellen wie
  // frueher in app.js: <35 ruhig, <55 beobachten, <75 Warnung, sonst Unwetter.
  function scoreLevel(score) {
    const v = num(score);
    return v >= 75 ? 4 : v >= 55 ? 3 : v >= 35 ? 2 : 0;
  }

  const num = v => (v == null || isNaN(v) ? 0 : +v);
  const str = v => (typeof v === "string" ? v.trim() : "");

  // "sturmwarnung" -> "Sturmwarnung", "GLÄTTE DURCH FROST" -> "Glätte durch Frost"
  function cap(s) {
    return String(s == null ? "" : s)
      .toLowerCase()
      .replace(/(^|[\s/-])([a-zäöü])/g, (m, a, b) => a + b.toUpperCase());
  }

  // Risikoscore 0..100 aus echten Werten (Peak-Stufe + Böen + CAPE + Starkregen).
  // Fehlende Felder zaehlen als 0 und nie als NaN: NaN wuerde die Ampel still
  // auf "gruen" fallen lassen, weil jeder Vergleich mit NaN false ist.
  function riskScore(a) {
    const o = a || {};
    let s = [0, 8, 38, 62, 84][num(o.peak)];
    s += Math.min(10, (num(o.maxGust) - 30) / 6);
    s += Math.min(8, num(o.maxCape) / 400);
    s += Math.min(8, num(o.maxPr1h) / 2);
    return Math.round(Math.min(100, Math.max(0, s)));
  }

  // Ein 24-Stunden-Fenster aus den Stunden zusammenfassen.
  // Bei Gleichstand gewinnt die erste Stunde (strikt >), damit die Kachel
  // nicht bei jedem Neu-Laden einen anderen Schwerpunkt zeigt.
  function windowStats(hs, from, to) {
    if (!Array.isArray(hs) || !hs.length) return null;
    const w = { from, to, start: hs[0].time, end: hs[hs.length - 1].time,
      peak: 0, peakTime: null, peakLabel: "", maxGust: 0, maxCape: 0, maxPr1h: 0, maxRisk: 0 };
    hs.forEach(x => {
      const gust = num(x.gust), cape = num(x.cape), pr = num(x.pr), risk = num(x.risk), lv = num(x.lv);
      if (gust > w.maxGust) w.maxGust = gust;
      if (cape > w.maxCape) w.maxCape = cape;
      if (pr > w.maxPr1h) w.maxPr1h = pr;
      if (risk > w.maxRisk) w.maxRisk = risk;
      if (lv > w.peak) { w.peak = lv; w.peakTime = x.time; w.peakLabel = x.label || ""; }
    });
    w.score = riskScore(w);
    return w;
  }

  // Amtliche DWD-Warnungen in die 3-Tage-Ampeln einrechnen: ein Fenster bekommt
  // die DWD-Stufe, wenn sich die Warnzeit damit ueberschneidet und sie hoeher ist.
  // Die uebergebenen Fenster werden nicht veraendert (neues Objekt pro Fenster).
  function mergeDwd(windows, dwd) {
    if (!Array.isArray(windows)) return windows;
    const items = (dwd && !dwd.unknown && Array.isArray(dwd.items) && dwd.items) || [];
    if (!items.length) return windows;
    return windows.map(w => {
      const ws = new Date(w.start).getTime(), we = new Date(w.end).getTime() + 3600000;
      let best = null;
      items.forEach(it => {
        if (!it) return;
        const lv = DWD_LV[it.sev] || 0;
        const on = it.onset ? Date.parse(it.onset) : -Infinity;
        const ex = it.expires ? Date.parse(it.expires) : Infinity;
        if (on < we && ex > ws && lv > w.peak && (!best || lv > best.lv)) best = { lv, it, on };
      });
      if (!best) return w;
      return { ...w, peak: best.lv, peakLabel: cap(best.it.event), official: true,
        peakTime: best.on > ws ? best.it.onset : w.start };
    });
  }

  // Gewitter-Konsens mehrerer Modelle: nur ab der aktuellen Stunde (i0), damit
  // vergange Stunden keinen Konsens vortaeuschen. Modellreihen, die fehlen,
  // zaehlen nicht in die Gesamtzahl.
  function stormVotes(hourly, i0, models) {
    const out = { total: 0, warn: 0, day: null };
    const h = hourly || {};
    const times = Array.isArray(h.time) ? h.time : [];
    if (!times.length) return out;
    const start = (typeof i0 === "number" && i0 > 0) ? i0 : 0;
    (Array.isArray(models) ? models : []).forEach(m => {
      const arr = h["weather_code_" + m];
      if (!Array.isArray(arr)) return;
      out.total++;
      let hit = -1;
      for (let i = start; i < arr.length; i++) {
        const c = arr[i];
        if (c != null && c >= 95) { hit = i; break; }
      }
      if (hit >= 0) {
        out.warn++;
        const t = times[hit];
        if (out.day === null || String(t) < String(out.day)) out.day = t;
      }
    });
    return out;
  }

  // DWD-Meldungen (Bright Sky) in die interne Form bringen. Unbekannte Severity
  // wird zu "minor" statt weggelassen - eine Warnung zu viel ist besser als eine
  // zu leise. Wirft bei Daten, die keine Liste sind; der Aufrufer faengt das als
  // "nicht abrufbar" ab.
  function dwdAlerts(json) {
    if (!json || !Array.isArray(json.alerts)) throw new Error("Bad shape");
    const items = json.alerts
      .filter(x => x && typeof x === "object")
      .map(x => {
        const sev = typeof x.severity === "string" && SEV_OK.includes(x.severity) ? x.severity : "minor";
        return {
          event: str(x.event_de) || str(x.event_en) || "Warnung",
          sev,
          onset: x.onset,
          expires: x.expires,
          instruction: str(x.instruction_de)
        };
      });
    const level = items.reduce((m, i) => Math.max(m, DWD_LV[i.sev] || 0), 0);
    return { level, items, cell: str(json.location && json.location.name), unknown: false };
  }

  return { DWD_LV, LVWORD, LV_COL, scoreLevel, cap, riskScore, windowStats, mergeDwd, stormVotes, dwdAlerts };
});

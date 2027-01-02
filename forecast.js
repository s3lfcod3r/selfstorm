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
  else {
    root.SelfStormForecast = api;
    // Test-Sandboxes mit eigenem window-Objekt (window !== globalThis):
    // app.js und map/dekarte.js lesen window.SelfStormForecast — ohne diese
    // Zeile waere es dort undefined. Im echten Browser ist window === root.
    if (typeof window !== "undefined" && window) window.SelfStormForecast = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Gueltiger WMO-Wettercode (4677): eine endliche Zahl von 0 bis 99.
  // null, leere Strings, Arrays und alles Ungueltige sind KEIN Code 0:
  // Number(null), Number("") und Number([]) waeren 0 und haetten fehlende
  // Daten als „Sonne“ interpretiert. Dieselbe Regel steht in wxicons.js (icon),
  // damit Wort und Bild nie auseinanderlaufen (Paritaet: tests/wxicons.cjs).
  function wxCode(code) {
    if (code == null || Array.isArray(code)) return null;
    if (typeof code === "string" && code.trim() === "") return null;
    const c = Number(code);
    return Number.isFinite(c) && c >= 0 && c <= 99 ? c : null;
  }

  // WMO-Wettercode -> Symbol und Wort. Eine Quelle fuer beide Seiten: die
  // „Jetzt“-Zeile in app.js und die Tageskarten in trend.js nutzen dieselbe
  // Deutung, damit „Regen“ nicht an einer Stelle anders heisst als an der
  // anderen. day=false (nachts) tauscht nur Sonne gegen Mond.
  // Der code kommt von open-meteo (weather_code, WMO 4677); ein unbekannter
  // oder fehlender Code fuehrt nicht zu einer Erfindung, sondern zu einem
  // neutralen Strich.
  function wmoText(code, day) {
    const c = wxCode(code);
    if (c == null) return ["—", ""];
    if (c >= 95) return ["⛈", "Gewitter"];
    if (c >= 85) return ["🌨", "Schneeschauer"];
    if (c >= 80) return ["🌦", "Regenschauer"];
    if (c >= 71) return ["🌨", "Schnee"];
    if (c >= 66) return ["🌧", "Eisregen"];
    if (c >= 61) return ["🌧", "Regen"];
    if (c >= 51) return ["🌦", "Niesel"];
    if (c === 45 || c === 48) return ["🌫", "Nebel"];
    if (c === 3) return ["☁️", "bedeckt"];
    if (c === 2) return [day ? "⛅" : "☁️", "teils bewölkt"];
    if (c === 1) return [day ? "🌤" : "🌙", "meist klar"];
    return day ? ["☀️", "sonnig"] : ["🌙", "klar"];
  }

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
  // Streng: null/undefined/leerer String sind NICHT finite (Number.isFinite).
  // Globales isFinite(null) waere true und haette fehlende Temperaturen als 0 Grade
  // gezaehlt — genau der Bug, den der Pruefbericht 2026-12-15 schon einmal auffand.
  const isNum = v => Number.isFinite(v);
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

  // Zeitstrings aus Open-Meteo und DWD in dieselbe absolute Zeit umrechnen.
  // Lokale Strings ohne Zone sind Ortszeit; Z und numerische Offsets sind
  // bereits absolut und bekommen keinen weiteren Orts-Offset.
  function timeValue(t, utcOffsetSeconds) {
    if (typeof t !== "string") return new Date(t).getTime();
    const offset = Number(utcOffsetSeconds);
    const offsetMs = (Number.isFinite(offset) ? offset : 0) * 1000;
    const absolute = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(t);
    const local = /^\d{4}-\d{2}-\d{2}T/.test(t) && !absolute;
    const parsed = Date.parse(local ? t + "Z" : t);
    return local ? parsed - offsetMs : parsed;
  }

  // Amtliche DWD-Warnungen in die 3-Tage-Ampeln einrechnen: ein Fenster bekommt
  // die DWD-Stufe, wenn sich die Warnzeit damit ueberschneidet und sie hoeher ist.
  // Die uebergebenen Fenster werden nicht veraendert (neues Objekt pro Fenster).
  function mergeDwd(windows, dwd, utcOffsetSeconds) {
    if (!Array.isArray(windows)) return windows;
    const items = (dwd && !dwd.unknown && Array.isArray(dwd.items) && dwd.items) || [];
    if (!items.length) return windows;
    return windows.map(w => {
      const ws = timeValue(w.start, utcOffsetSeconds), we = timeValue(w.end, utcOffsetSeconds) + 3600000;
      let best = null;
      items.forEach(it => {
        if (!it) return;
        const lv = DWD_LV[it.sev] || 0;
        const on = it.onset ? timeValue(it.onset, utcOffsetSeconds) : -Infinity;
        const ex = it.expires ? timeValue(it.expires, utcOffsetSeconds) : Infinity;
        if (on < we && ex > ws && lv > w.peak && (!best || lv > best.lv)) best = { lv, it, on };
      });
      if (!best) return w;
      return { ...w, peak: best.lv, peakLabel: cap(best.it.event), official: true,
        peakTime: best.on > ws ? best.it.onset : w.start };
    });
  }

  // ---------- summaryPeak: eine Gefahr, ein Beginn fuer Karte und Heute-Band ----------
  // Die Zusammenfassung (app.js paintCard: Fazit und Heute-Band) zeigt EINE Gefahr
  // mit EINEM Beginn. Bisher kam der Name aus dwd.items[0], die Zeit aber immer
  // aus a.peakTime — bei mehreren amtlichen Meldungen konnten Name und Beginn zu
  // verschiedenen Vorgaengen gehoeren. Hier liegt die gemeinsame, testbare Regel:
  // - Ist die modellbasierte Spitze hoeher (a.peak > amtliche Stufe), bleiben
  //   deren eigene Gefahr (peakLabel) und Zeit (peakTime) massgeblich.
  // - Sonst zaehlt die hoechste amtliche Warnung: hoechste DWD-Stufe, bei
  //   Gleichstand der frueheste gueltige Beginn, dann der Name — unabhaengig von
  //   der Reihenfolge in dwd.items. Ihre Zeit ist der EIGENE onset dieser
  //   Meldung, nie das peakTime des Modells davorgesetzt.
  // Nennt die gewaehlte Meldung keinen gueltigen Beginn, ist time null: keine
  // erfundene Zeit-Zuordnung. Ein nicht abrufbares dwd (unknown) zaehlt wie
  // keine Meldung; die Stufe wird aus den Meldungen selbst abgeleitet (wie
  // mergeDwd), nicht aus dem Feld dwd.level.
  // Rueckgabe: { lvl, label, time, official } — lvl ist die hoehere der beiden
  // Stufen, label/time gehoeren immer zu derselben Quelle.
  // Die Onset-Zeiten werden wie in mergeDwd/nowIndex mit timeValue und dem
  // utc_offset_seconds der API interpretiert: Ortszeit ohne Zone bekommt den
  // Orts-Offset abgezogen, Zeitstrings mit Z oder numerischem Offset sind
  // bereits absolut und werden NICHT doppelt korrigiert. Ohne diesen Parameter
  // waeren die Beginne browserabhaengig geparst (Date.parse ohne Zone nutzt die
  // Zeitzone des Geraets) und koennten von mergeDwd abweichen — dann wuerden
  // Name/Stufe/Beginn in Fazit und Heute-Band nicht mehr zusammenpassen.
  function summaryPeak(a, dwd, utcOffsetSeconds) {
    const peak = a && Number.isFinite(a.peak) ? a.peak : 0;
    const items = (dwd && !dwd.unknown && Array.isArray(dwd.items)) ? dwd.items : [];
    let best = null, bestLv = 0, bestOn = Infinity, bestName = "";
    items.forEach(it => {
      if (!it) return;
      const lv = DWD_LV[it.sev] || 0;
      const parsed = it.onset ? timeValue(it.onset, utcOffsetSeconds) : NaN;
      const on = Number.isFinite(parsed) ? parsed : Infinity;   // ohne Beginn steht sie zuletzt
      const name = String(it.event == null ? "" : it.event).toLowerCase();
      if (!best || lv > bestLv
        || (lv === bestLv && (on < bestOn || (on === bestOn && name < bestName)))) {
        best = it; bestLv = lv; bestOn = on; bestName = name;
      }
    });
    const lvl = Math.max(peak, bestLv);
    if (best && bestLv >= peak) {
      const parsed = best.onset ? timeValue(best.onset, utcOffsetSeconds) : NaN;
      return { lvl, label: cap(best.event), time: Number.isFinite(parsed) ? best.onset : null, official: true };
    }
    return { lvl, label: a && a.peakLabel ? a.peakLabel : "", time: a && a.peakTime ? a.peakTime : null, official: false };
  }

  // ---------- combineAlerts: dieselbe Meldung nur EINMAL zeigen ----------
  // Der DWD gibt eine Nebelwarnung schon mal in zwei Portionen — 21:00-00:00
  // und 00:00-06:00 Uhr — mit wortgleichem Hinweistext. Die BBK-Meldung des
  // selben Vorgangs kann dazukommen. Fuer den Leser ist das EINE Lage, und zwei
  // Zeilen mit identischem Text wirken wie ein Anzeigefehler.
  //
  // gemeldet wird nur, wenn wirklich nichts Neues dazukommt: gleiches Ereignis
  // (label), gleiche Stufe und zeitliche BERUEHRUNG oder UEBERLAPPUNG. Die
  // QUELLE ist bewusst kein Kriterium — fuer den Leser ist es dieselbe Lage, ob
  // sie DWD, BBK oder beide melden. Zwei Warnungen desselben Typs mit einer
  // Luecke in der Zeit bleiben dagegen zwei Zeilen: zusammenzuschieben, was
  // zeitlich nicht zusammengehoert, waere erfinderischer als eine Doppelung.
  // Als Text gewinnt der ausfuehrlichere (der DWD-Hinweis enthaelt die
  // Handlungsempfehlung), der BBK-Anteil bleibt als Flag, damit der Link zur
  // Originalmeldung sichtbar bleibt.
  //
  // Eingabe (bereits vereinheitlicht, app.js kennt beide Quellenformen):
  //   { label, sev, onset, expires, text, quelle }   quelle: "dwd" | "bbk"
  // Rueckgabe wie Eingabe, aber zusammengefasst, sortiert ab onset, mit
  //   anzahl = wie viele Meldungen in diesem Eintrag stecken
  //   bbk    = true, wenn irgendeine BBK-Meldung darin steckt (Link bleibt so
  //            erhalten, auch wenn der DWD denselben Vorfall meldet)
  //   quelle = die Quelle der ERSTEN Meldung dieser Gruppe ("dwd" oder "bbk") —
  //            sie bestimmt, wie die Zeile aussieht
  function combineAlerts(items) {
    const list = (Array.isArray(items) ? items : []).filter(x => x && typeof x === "object");
    const t = v => (v == null ? null : Date.parse(v));
    const key = x => [x.label, x.sev].map(v => String(v == null ? "" : v).replace(/\s+/g, " ").trim().toLowerCase()).join("\u0000");
    // Ausfuehrlicherer Text gewinnt; bei Gleichstand der DWD (seine Hinweise
    // enthalten die Handlungsempfehlung, der BBK-Text ist nur eine Klassifikation).
    const better = (a, b, quelle) => {
      if (a == null || a === "") return b || "";
      if (b == null || b === "") return a;
      if (b.length !== a.length) return b.length > a.length ? b : a;
      return quelle === "dwd" ? b : a;
    };
    const out = [];
    list.forEach(x => {
      const k = key(x), on = t(x.onset), ex = t(x.expires);
      const hit = out.find(o => o._k === k && (o.ex == null || on == null || on <= o.ex)
                              && (ex == null || o.on == null || o.on <= ex));
      if (hit) {
        if (on != null && (hit.on == null || on < hit.on)) { hit.on = on; hit.onset = x.onset || hit.onset; }
        if (ex != null && (hit.ex == null || ex > hit.ex)) { hit.ex = ex; hit.expires = x.expires || hit.expires; }
        hit.text = better(hit.text, x.text, x.quelle);
        hit.anzahl += 1;
        if (x.quelle === "bbk") hit.bbk = true;
        return;
      }
      out.push({ _k: k, label: x.label, sev: x.sev, text: x.text, quelle: x.quelle,
        onset: x.onset, expires: x.expires, on, ex, anzahl: 1, bbk: x.quelle === "bbk" });
    });
    out.sort((a, b) => (a.on == null ? -Infinity : a.on) - (b.on == null ? -Infinity : b.on));
    return out.map(o => ({ label: o.label, sev: o.sev, text: o.text, onset: o.onset, expires: o.expires,
      anzahl: o.anzahl, bbk: o.bbk, quelle: o.quelle }));
  }

  // Gewitter-Konsens mehrerer Modelle: nur ab der aktuellen Stunde (i0), damit
  // vergange Stunden keinen Konsens vortaeuschen. Modellreihen, die fehlen,
  // zaehlen nicht in die Gesamtzahl — und auch Reihen ohne EINEN gueltigen Code
  // im betrachteten Zeitraum nicht: lauter null/leer/unbekannt heisst
  // „unbekannt“, nicht „kein Gewitter“. Nur eine Reihe mit mindestens einem
  // gueltigen Wettercode erhoeht total; ohne gueltige Reihe bleibt total 0 und
  // der Vertrauenstext in app.js sagt „nicht verfügbar“ statt hoch/mittel.
  function stormVotes(hourly, i0, models) {
    const out = { total: 0, warn: 0, day: null };
    const h = hourly || {};
    const times = Array.isArray(h.time) ? h.time : [];
    if (!times.length) return out;
    const start = (typeof i0 === "number" && i0 > 0) ? i0 : 0;
    (Array.isArray(models) ? models : []).forEach(m => {
      const arr = h["weather_code_" + m];
      if (!Array.isArray(arr)) return;
      let gueltig = false, hit = -1;
      for (let i = start; i < arr.length; i++) {
        const c = wxCode(arr[i]);
        if (c == null) continue;
        gueltig = true;
        if (c >= 95) { hit = i; break; }
      }
      if (!gueltig) return;   // das Modell hat keine Aussage: nicht mitzaehlen
      out.total++;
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

  // ---------- analyze: Grundanalyse frueher in app.js ----------
  // Reine Logik (kein DOM, kein fetch): nimmt den Open-Meteo-Block und den Index
  // der aktuellen Stunde als Argument. Die Gefahren-Schwellen kommen aus
  // hazards.js (Browser: window.SelfStormHazards, Node: require).
  // Karten-Gruppe je Gefahr-Kategorie — haengt an HAZ_CAT in hazards.js.
  const CAT_GROUP={1:"gth",2:"wind",3:"rain",4:"heat",5:"frost",6:"snow",7:"fog"};

  function hazApi(){
    if(typeof require==="function"){ try{ return require("./hazards.js"); }catch(e){} }
    // Browser: hazards.js haengt das API an window.SelfStormHazards. Auch die
    // UMD-Root-Variable (globalThis/root) abfragen — im Browser ist das dasselbe,
    // aber in Sandboxes/Tests mit eigenem window kann es abweichen.
    const r=(typeof root!=="undefined"&&root&&root.SelfStormHazards)
      ||(typeof window!=="undefined"&&window&&window.SelfStormHazards)
      ||(typeof globalThis!=="undefined"&&globalThis&&globalThis.SelfStormHazards);
    return r||{};
  }

  // Genaue Zahl zum Ereignisse-Label (frueher in app.js).
  function detailFor(label, v){
    if(/Hitze/.test(label)) return Math.round(v.temp)+"°C";
    if(/Frost|Glätte|Glatteis/.test(label)) return Math.round(v.temp)+"°C";
    if(/Schnee/.test(label)) return (Math.round(v.snow*10)/10)+" cm";
    if(/Nebel/.test(label)) return v.vis?("Sicht "+Math.round(v.vis)+" m"):"";
    if(/Gewitter|Hagel/.test(label) && v.cape>=800) return "CAPE "+Math.round(v.cape);
    return "";
  }

  // Index der aktuellen Stunde in einer Zeitreihe (frueher in app.js).
  // Rein: `now` als Argument, damit Tests deterministisch bleiben.
  // Open-Meteo-Zeitstrings sind Ortszeit ohne Zone. `utcOffsetSeconds` aus der
  // Antwort wird abgezogen; mit Z oder numerischem Offset sind sie bereits
  // absolut und werden unveraendert geparst.
  function nowIndex(times, now, utcOffsetSeconds){
    if(!Array.isArray(times)) return 0;
    const n=(typeof now==="number")?now:Date.now();
    let b=0;
    for(let i=0;i<times.length;i++){ if(timeValue(times[i],utcOffsetSeconds)<=n) b=i; else break; }
    return b;
  }

  // 72-Stunden-Grundanalyse: Ereignisse, Peak, Tags, Gefahren-Gruppen, Risiko
  // pro Stunde und die drei 24-Stunden-Fenster. Nur ab i0 bewerten — vergange
  // Stunden zaehlen nicht. Fehlende Temperatur bleibt null (hazardHits
  // ueberspringt dann Hitze/Frost/Glaeitte staett 0 Grad).
  function analyze(fc, i0){
    const H=hazApi();
    if(typeof H.hazardHits!=="function") throw new Error("SelfStorm: hazards.js fehlt vor forecast.js (Skript-Reihenfolge pruefen)");
    if(!fc||!fc.hourly||!Array.isArray(fc.hourly.time)) return null;
    const h=fc.hourly, t=h.time;
    const start=(typeof i0==="number"&&i0>0)?i0:0;
    const out={events:[], peak:0, peakTime:null, peakLabel:"",
      tags:new Set(), groupLv:new Map(), hourlyRisk:[], hours:[], maxGust:0, maxCape:0, maxPr1h:0,
      maxTemp:-Infinity, minTemp:Infinity, minVis:Infinity, i0:start};
    for(let i=start;i<Math.min(t.length,start+72);i++){
      const code=h.weather_code[i], cape=num(h.cape[i]), gust=num(h.wind_gusts_10m[i]),
            pr=num(h.precipitation[i]),
            tempRaw=h.temperature_2m?h.temperature_2m[i]:null,
            temp=num(tempRaw),
            snow=num(h.snowfall&&h.snowfall[i]), vis=num(h.visibility&&h.visibility[i]);
      const hits=H.hazardHits(code,cape,gust,pr,tempRaw,snow,vis);
      // kontinuierliche Risikostufe 0..1 fuer das Verlaufsband
      const risk=Math.min(1,Math.max(
        cape/2500, gust/110, pr/18,
        temp>=28?(temp-28)/12:0, snow/12,
        vis>0&&vis<1000?(1000-vis)/900:0
      ));
      out.hourlyRisk.push(risk);
      const top0=hits.length?H.topHazard(hits):null;
      const lv0=top0?top0.lv:0;
      out.hours.push({time:t[i], risk, gust, cape, pr, lv:lv0, label:top0?top0.label:"",
        score:riskScore({peak:lv0,maxGust:gust,maxCape:cape,maxPr1h:pr})});
      if(gust>out.maxGust) out.maxGust=gust;
      if(cape>out.maxCape) out.maxCape=cape;
      if(pr>out.maxPr1h) out.maxPr1h=pr;
      if(isNum(tempRaw)){ if(tempRaw>out.maxTemp) out.maxTemp=tempRaw; if(tempRaw<out.minTemp) out.minTemp=tempRaw; }
      if(vis>0&&vis<out.minVis) out.minVis=vis;
      if(!hits.length) continue;
      const top=H.topHazard(hits), lv=top.lv, label=top.label;
      hits.forEach(x=>{
        out.tags.add(x[1]);
        const g=CAT_GROUP[H.HAZ_CAT[x[1]]||0];
        if(g){ const cur=out.groupLv.get(g)||0; if(x[0]>cur) out.groupLv.set(g,x[0]); }
      });
      if(lv>=2){ out.events.push({time:t[i], lv, label, detail:detailFor(label,{cape,temp,snow,vis})}); }
      if(lv>out.peak){ out.peak=lv; out.peakTime=t[i]; out.peakLabel=label; }
    }
    if(!isNum(out.minVis)) out.minVis=null;
    out.score=riskScore(out);
    out.windows=[[0,24],[24,48],[48,72]].map(([a,b])=>windowStats(out.hours.slice(a,b),a,b)).filter(Boolean);
    return out;
  }
  // ---------- trendDays: Mittelkurs ab Tag 5 — bewusst KEINE Ampel ----------
  // Die Ampel endet bei 72 Stunden: Groessen wie Boeen, CAPE und mm/h sind
  // jenseits von drei Tagen nicht vorhersagbar (Hagel ist selbst an Tag 1 Glueck).
  // Was ab Tag 5 etwas taugt, ist der grobe Kurs — Temperaturkorridor und
  // Nass/Trocken-Neigung. Diese Funktion wertet nichts: kein Level, kein Score,
  // kein Ampelwort. Sie lasst die SPREIZUNG stehen, statt sie wegzuflaechen —
  // ein Mittelwert aus zwei Modellen, die 6 Grad auseinanderliegen, waere eine
  // erfundene Zahl.
  //
  // daily  : der daily-Block einer Open-Meteo-Antwort (Spalten mit Modellsuffix)
  // models : Modellnamen, deren Suffixspalten gezaehlt werden; ohne sie zaehlt
  //          die Basisspalte ohne Suffix (best_match)
  // von/bis: Tages-Indizes in daily.time (0 = heute)
  // Rueckgabe: ein Eintrag pro Tag mit Daten — leeres Array, wenn nichts taugt.
  //   { date, lo, hi, span, spread, n, pr, wet }
  //   lo/hi = unterste/oberste Modellkante (Grad), span = hi-lo,
  //   spread = wie weit die Modelle beim Tageshoch auseinanderliegen,
  //   n      = Modelle mit mindestens einem Wert an diesem Tag,
  //   pr     = groesstes Tagesnass der Modelle (mm), null = kein Modellwert
  //   wet    = ab 1 mm, null = Regen unbekannt
  //   hoch   = Tageshoch jedes Modells in Modellreihenfolge (null = Modell hat
  //            an dem Tag nichts) — fuer die Ansicht, die beide Modelle
  //            getrennt zeichnet, statt die Differenz zu verstecken
  function trendDays(daily, models, von, bis) {
    const d = daily || {};
    const times = Array.isArray(d.time) ? d.time : [];
    if (!times.length) return [];
    const list = (Array.isArray(models) && models.length) ? models : null;
    const a = Math.max(0, Math.round(num(von)));
    const b = Math.min(times.length - 1, Math.round(num(bis)));
    if (b < a) return [];

    // Zeilen = ein Modell pro Eintrag (oder die einzelne Basisspalte).
    const reihen = [];
    if (list) {
      for (const m of list) {
        const tmax = d["temperature_2m_max_" + m];
        const tmin = d["temperature_2m_min_" + m];
        const pr = d["precipitation_sum_" + m];
        // Wettercode und Regen-Wahrscheinlichkeit sind Zusatzfelder: ein Abruf
        // ohne sie (aeltere Aufrufer, Teilausfall) liefert weiterhin Tage —
        // die Karten zeigen dann nur ohne Symbol und ohne Prozent.
        const wc = d["weather_code_" + m];
        const pp = d["precipitation_probability_max_" + m];
        if (Array.isArray(tmax) || Array.isArray(tmin) || Array.isArray(pr)) reihen.push({ name: m, tmax, tmin, pr, wc, pp });
      }
    } else if (Array.isArray(d.temperature_2m_max) || Array.isArray(d.precipitation_sum)) {
      reihen.push({ name: null, tmax: d.temperature_2m_max, tmin: d.temperature_2m_min,
        pr: d.precipitation_sum, wc: d.weather_code, pp: d.precipitation_probability_max });
    }
    if (!reihen.length) return [];

    const out = [];
    for (let i = a; i <= b; i++) {
      const kanten = [], hohe = [], nasse = [], code = [], prob = [];
      // hoheJ: Tageshoch pro Modell an genau diesem Tag, in Modellreihenfolge.
      // null wenn ein Modell an dem Tag nichts liefert — die Ansicht darf dann
      // keine Linie durch eine erfundene Lücke ziehen.
      const hoheJ = reihen.map(() => null);
      let n = 0;
      for (let ri = 0; ri < reihen.length; ri++) {
        const r = reihen[ri];
        const hi = r.tmax ? r.tmax[i] : null, lo = r.tmin ? r.tmin[i] : null, p = r.pr ? r.pr[i] : null;
        if (!(isNum(hi) || isNum(lo) || isNum(p))) continue;
        n++;
        if (isNum(hi)) { hohe.push(+hi); kanten.push(+hi); hoheJ[ri] = r1(+hi); }
        if (isNum(lo)) kanten.push(+lo);
        if (isNum(p)) nasse.push(+p);
        if (isNum(r.wc && r.wc[i])) code.push(Math.round(+r.wc[i]));
        if (isNum(r.pp && r.pp[i])) prob.push(Math.round(+r.pp[i]));
      }
      if (!n || !kanten.length) continue;          // leerer Tag -> kein Balken
      const lo = Math.min.apply(null, kanten), hi = Math.max.apply(null, kanten);
      // Spreizung nur beim Tageshoch: sie sagt, wie uneins die Modelle ueber die
      // Waerme sind. Bei einem Modell ist sie 0 — dann fehlt der Vergleich.
      const spread = hohe.length > 1 ? Math.max.apply(null, hohe) - Math.min.apply(null, hohe) : 0;
      const pr = nasse.length ? Math.max.apply(null, nasse) : null;
      // Ein Symbol gibt es nur, wenn die Modelle desselben Codes melden. Melden
      // sie Sonne und Schneeschauer, waere ein Symbol eine Erfindung — code
      // bleibt null und die Karte sagt "uneins" statt zu raten.
      const einig = code.length > 0 && code.every(c => c === code[0]);
      // Regen-Wahrscheinlichkeit: der hoechste Wert der Modelle. "bis" nennt die
      // Karte nur, wenn die Modelle auseinanderliegen — das steht dann auch da.
      const probMax = prob.length ? Math.max.apply(null, prob) : null;
      const probMin = prob.length ? Math.min.apply(null, prob) : null;
      out.push({ date: String(times[i]), lo: r1(lo), hi: r1(hi), span: r1(hi - lo),
        spread: r1(spread), n, pr: pr == null ? null : r1(pr), wet: pr == null ? null : pr >= 1, hoch: hoheJ,
        // codes = was jedes Modell einzeln meldet. Die Karten zeigen bei
        // Uneinigkeit beide Symbole nebeneinander — ehrlicher als ein Strich,
        // weil "die Modelle sind uneins" ohne Angabe niemandem weiterhilft.
        code: einig ? code[0] : null, codes: code.slice(), codeUneins: code.length > 1 && !einig,
        prob: probMax, probUneins: prob.length > 1 && probMax !== probMin });
    }
    return out;
  }
  // Eine Nachkommastelle reicht dem Nutzer — und macht Tests vergleichbar.
  const r1 = v => Math.round(num(v) * 10) / 10;

  // ---------- normalizeFc: Open-Meteo-Modell-Spalten zurueck auf Kombi ----------
  // Mit models=... liefert Open-Meteo jede Variable PRO MODELL
  // (weather_code_icon_seamless usw.) statt der Kombinationsspalte, auf der der
  // Kern rechnet. Diese Funktion stellt die Kombi-Spalten in hourly, current,
  // minutely_15 und daily wieder her (Standard: das erste angegebene Modell).
  // Bereits vorhandene Basiswerte bleiben stehen; alle Modell-Spalten bleiben
  // fuer stormVotes und trendDays erhalten. Response-Formen ohne Suffix (schon
  // Kombi) kommen unveraendert durch — identisches Objekt wird zurueckgegeben.
  function normalizeFc(fc, models){
    if(!fc||typeof fc!=="object"||Array.isArray(fc)) return fc;
    const list=Array.isArray(models)&&models.length?models:null;
    const candidates=list||["icon_seamless","gfs_seamless","ecmwf_ifs025","gem_seamless"];
    const suf=key=>{ for(const m of candidates){
      if(key.endsWith("_"+m)) return [key.slice(0,key.length-m.length-1),m]; } return null; };
    const out={...fc};
    let changed=false;
    for(const name of ["hourly","current","minutely_15","daily"]){
      const block=fc[name];
      if(!block||typeof block!=="object"||Array.isArray(block)) continue;
      const norm={...block};
      let blockChanged=false;
      for(const key of Object.keys(block)){
        if(key==="time"||key==="interval") continue;
        const sp=suf(key);
        if(!sp) continue;
        const [base,m]=sp;
        const first=m===candidates[0];
        if(!first||norm[base]!=null) continue;
        norm[base]=block[key];
        blockChanged=true;
      }
      if(blockChanged){ out[name]=norm; changed=true; }
    }
    return changed?out:fc;
  }
  return { DWD_LV, LVWORD, LV_COL, scoreLevel, cap, riskScore, windowStats, mergeDwd, summaryPeak, stormVotes, dwdAlerts, combineAlerts, analyze, detailFor, nowIndex, normalizeFc, CAT_GROUP, trendDays, wmoText };
});

(function(){
  "use strict";
  const GEO="https://geocoding-api.open-meteo.com/v1/search";
  const FC="https://api.open-meteo.com/v1/forecast";
  const ZIP="https://api.zippopotam.us/de/";
  const KEY="selfstorm.locations.v1";
  const MODELS=["icon_seamless","gfs_seamless","ecmwf_ifs025","gem_seamless"];
  const WD=["So","Mo","Di","Mi","Do","Fr","Sa"];
  // Timeout fuer alle Aussendaten (Open-Meteo, Suche, PLZ) — wie beim DWD-Abruf.
  // Haengt ein Dienst, bleibt eine Karte nicht ewig auf "Laedt …" stehen.
  const TO=12000;
  // Im geöffneten Browser alle 15 Minuten frisch abrufen. Kein Timer im
  // Hintergrund: Browser und Handy können ihn dort ohnehin anhalten.
  const AUTO_REFRESH=15*60*1000;
  let refreshTimer=null, refreshRunning=null, refreshQueued=false;
  // Trend-Fenster ab Tag 5 (Index 4) bis Tag 12. Bewusst kein Ampelbereich:
  // die Ampel endet bei 72 Stunden. TREND_MODELS sind die zwei Modelle, die
  // wirklich bis Tag 12 reichen — ICON liefert nur 7, GEM 9 Tage (gemessen
  // 2026-12-17), und ein Kurs aus Modellen mit Luecken waer eine halbe Zahl.
  const TREND_VON=4, TREND_BIS=11;
  const TREND_MODELS=["ecmwf_ifs025","gfs_seamless"];
  function fetchT(url,signal){
    const t=AbortSignal.timeout(TO);
    return fetch(url,{signal:(signal&&AbortSignal.any)?AbortSignal.any([signal,t]):(signal||t)});
  }

  const $=s=>document.querySelector(s);
  const q=$("#q"), results=$("#results"), examples=$("#examples"), list=$("#list"),
        emptyState=$("#emptyState"), toolbar=$("#toolbar"), updated=$("#updated"),
        mid=$("#mid");

  let locations=load();

  // Koordinaten eines gespeicherten Orts: echte Zahlen UND numerische Strings
  // ("53.55") zaehlen als gueltig — id() hat sie schon immer ueber Number()
  // akzeptiert, sie sind also Bestandsdaten. Wirklich ungueltig sind nur leer,
  // null, boolesch, Text oder nicht endliche Zahlen.
  function coord(v){
    if(typeof v==="number") return Number.isFinite(v)?v:NaN;
    if(typeof v==="string"&&v.trim()!=="") return Number(v);   // Number() ist NaN bei Text
    return NaN;
  }
  // Gespeicherte Orte werden beim Laden geprueft. Nur wirklich ungueltige
  // Eintraege (z. B. lat:"bad" aus einer alten Version) werden entfernt und der
  // Speicher bereinigt — gueltige Bestandsdaten mit String-Koordinaten bleiben
  // im Speicher unveraendert stehen und werden nicht stille geloescht. In der
  // Liste selbst werden sie in echte Zahlen umgewandelt, damit bbk-geo und die
  // Abruf-URLs durchgehend Zahlen bekommen (neue Suche/Geolocation liefern
  // ohnehin echte Zahlen).
  function load(){
    let raw;
    try{ raw=JSON.parse(localStorage.getItem(KEY)); }catch(e){ return [] }
    if(!Array.isArray(raw)) return [];
    const gut=raw.filter(l=>l&&typeof l==="object"&&
      Number.isFinite(coord(l.lat))&&Number.isFinite(coord(l.lon)));
    if(gut.length!==raw.length){
      try{ localStorage.setItem(KEY,JSON.stringify(gut)); }catch(e){}   // Bereinigung ist optional
    }
    return gut.map(l=>({...l,lat:coord(l.lat),lon:coord(l.lon)}));
  }
  function save(){
  localStorage.setItem(KEY, JSON.stringify(locations));
  window.dispatchEvent(new Event('selfstorm:locations'));
}
  // Schluessel eines Orts. Wirft bewusst nie: selbst ein kaputter Eintrag darf
  // render(), applySort() oder removeLocation() nicht zum Absturz bringen.
  function id(l){
    const la=Number(l.lat), lo=Number(l.lon);
    return (Number.isFinite(la)?la.toFixed(3):String(l.lat))+","+(Number.isFinite(lo)?lo.toFixed(3):String(l.lon));
  }

  // ---------- Suche ----------
  // Race-Sperre: beim Live-Tippen kann eine aeltere Suche laenger dauern als
  // die neuere. Sie wird abgebrochen und ihre Antwort ignoriert (my!==searchSeq),
  // damit eine spaete, fruehere Antwort nicht die aktuellen Treffer uebersreibt.
  let searchCtrl=null, searchSeq=0;
  async function search(term){
    term=term.trim(); if(!term) return;
    const my=++searchSeq;
    if(searchCtrl) searchCtrl.abort();
    searchCtrl=new AbortController();
    results.innerHTML='<span class="chip">Suche…</span>';
    try{
      let hits=[];
      if(/^\d{4,5}$/.test(term)){
        hits=await searchZip(term,searchCtrl.signal);
        if(!hits.length) hits=await searchName(term,searchCtrl.signal);
      }else{
        hits=await searchName(term,searchCtrl.signal);
      }
      if(my!==searchSeq) return;   // zwischendurch kam eine neuere Suche
      renderResults(hits);
    }catch(e){
      if(my!==searchSeq||e.name==="AbortError") return;
      results.innerHTML='<span class="chip">Suche fehlgeschlagen — bitte erneut versuchen.</span>';
    }
  }
  async function searchName(term,signal){
    const r=await fetchT(`${GEO}?name=${encodeURIComponent(term)}&count=8&language=de&format=json`,signal);
    const j=await r.json();
    return deErst((j.results||[]).map(x=>({
      name:x.name, lat:x.latitude, lon:x.longitude,
      sub:[x.admin1, x.country_code].filter(Boolean).join(", ")
    })));
  }
  // Deutschland zuerst: die Seite rechnet mit DWD- und BBK-Daten, auslaendische
  // Treffer bleiben erreichbar, stehen aber hinten. Reihenfolge bleibt stabil.
  function deErst(hits){
    const imLand=h=>/(^|, )DE$/.test(h.sub||"")?0:1;
    return hits.map((h,i)=>[imLand(h),i,h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2]);
  }
  async function searchZip(plz,signal){
    const r=await fetchT(ZIP+plz,signal);
    if(!r.ok) return [];
    const j=await r.json();
    return (j.places||[]).map(p=>({
      name:plz+" "+p["place name"],
      lat:parseFloat(p.latitude), lon:parseFloat(p.longitude),
      sub:"Deutschland"
    }));
  }
  function renderResults(hits){
    if(!hits.length){ results.innerHTML='<span class="chip">Nichts gefunden. Anderen Begriff probieren?</span>'; return; }
    results.innerHTML="";
    hits.forEach(h=>{
      const c=document.createElement("button");
      c.className="chip";
      c.innerHTML=`${escapeHtml(h.name)} <small>${escapeHtml(h.sub||"")}</small>`;
      c.onclick=()=>addLocation(h);
      results.appendChild(c);
    });
  }
  // Beispielorte liegen in ihrem eigenen Behaelter (#examples) - sonst verwechselt
  // man sie mit den echten Treffern, weil beim Tippen beide unter der Suche stehen.
  function exampleChips(){
    const ex=[{name:"Hamburg",lat:53.55,lon:9.99,sub:"HH, DE"},
              {name:"München",lat:48.14,lon:11.58,sub:"BY, DE"},
              {name:"Köln",lat:50.94,lon:6.96,sub:"NRW, DE"}];
    if(!examples) return;
    examples.innerHTML="";
    ex.forEach(h=>{
      const c=document.createElement("button");
      c.className="chip"; c.innerHTML=`${escapeHtml(h.name)} <small>${escapeHtml(h.sub)}</small>`;
      c.onclick=()=>addLocation(h); examples.appendChild(c);
    });
  }

  function addLocation(h){
    if(!h||typeof h.lat!=="number"||!Number.isFinite(h.lat)||
       typeof h.lon!=="number"||!Number.isFinite(h.lon)) return;   // keine ungueltigen Koordinaten speichern
    const loc={name:h.name, lat:h.lat, lon:h.lon, sub:h.sub||""};
    if(locations.some(l=>id(l)===id(loc))){ q.value=""; results.innerHTML=""; return; }
    locations.push(loc); save(); q.value=""; results.innerHTML="";
    render(); loadOne(loc);
  }
  function removeLocation(loc){
    locations=locations.filter(l=>id(l)!==id(loc)); save();
    cardLevels.delete(id(loc)); cardPeak.delete(id(loc)); warnData.delete(id(loc));
    trendCtx.delete(id(loc)); setAlertStatus(); render();
  }

  // ---------- Analyse (alle Gefahren) ----------
  // Ohne hazards.js (fehlende Datei) stuerzt die Seite nicht ab: leere Tabellen
  // statt TypeError — analog zur FS-Absicherung darunter. Mit Modul sind die
  // Hinweise wie bisher da.
  const HAZ=window.SelfStormHazards||{HAZ_ADVICE:{},HAZ_CAT:{}}, HAZ_ADVICE=HAZ.HAZ_ADVICE;
  if(!window.SelfStormHazards) console.error("SelfStorm: hazards.js fehlt - ohne Gefahren-Heuristik keine Hinweise (Skript-Reihenfolge pruefen)");
  // Rechen-Kern: Score, 24-Stunden-Fenster, DWD-Merge, Modell-Konsens und die
  // Normalisierung amtlicher Meldungen stecken in forecast.js (UMD wie hazards.js)
  // und sind dort in Node getestet: node tests/forecast.cjs
  const FS=window.SelfStormForecast;
  if(!FS) console.error("SelfStorm: forecast.js fehlt - ohne Rechen-Kern keine Ampeln (Skript-Reihenfolge pruefen)");
  const { windowStats, riskScore, mergeDwd, cap, LVWORD, LV_COL, scoreLevel }=FS||{};
  // Ampelwort und Ampelfarbe haben genau EINEN Ursprung (forecast.js). Die
  // Rueckfallwerte unten sind nur fuer den Fall, dass forecast.js nicht geladen
  // wurde - dann bleibt die Seite bedienbar und zeigt Fehlerkarten statt Weiss.
  const LV0=(LV_COL&&LV_COL[0])||"#3fb56b";
  const lvWord=l=>(LVWORD&&LVWORD[l])||"Ruhig";
  const lvCol=l=>(LV_COL&&LV_COL[l])||LV0;
  // detailFor, HAZ_GROUP und analyze stehen jetzt im Rechen-Kern
  // forecast.js (FS) — dort sind sie ohne DOM und ohne Netzwerk getestet.
  // Kategorien der Risiko-Chips. Das Wort steht NACKT da, das Bild kommt aus
  // wxicons.js (ui()) — ein Emoji neben "Sturm" malt das Betriebssystem, und
  // auf Geraten ohne Farb-Emoji-Schrift ist es ein weisser Umriss, der neben
  // dem Wort nichts erklaert. Der Name ist Schluessel: fehlt das Zeichen, bleibt
  // nur das Wort uebrig, statt dass ein falsches Symbol erklaert.
  const UI=(typeof SelfStormWx!=="undefined"&&SelfStormWx.ui)?SelfStormWx.ui:(()=>""),
        UI_C={gth:"gewitter",wind:"wind",rain:"rain",heat:"hitze",frost:"frost",snow:"schnee",fog:"nebel"},
        GROUP_NAME={gth:"Gewitter & Hagel",wind:"Sturm",rain:"Starkregen",
                    heat:"Hitze",frost:"Frost & Glätte",snow:"Schnee",fog:"Nebel"};
  // Chip = Zeichen + Wort. aria-hidden am Bild, weil das Wort schon alles sagt.
  const groupChip=g=>`<span class="rchip-svg" aria-hidden="true">${UI(UI_C[g]||"")}</span>`;
  // Wrapper-Span mit Groessen-Regel: ein nacktes Inline-SVG ohne eigene CSS-
  // Regel ist 300x150 px gross und sprengt jeden Knopf.
  const uiSpan=n=>`<span class="ui-i" aria-hidden="true">${UI(n)}</span>`;
  // Fenster und Score kommen aus forecast.js (siehe FS oben).
  function scoreColor(score,lv){
    if(lv>=4||score>=75) return "var(--red)";
    if(lv>=3||score>=55) return "var(--orange)";
    if(lv>=2||score>=35) return "var(--yellow)";
    return "var(--green)";
  }

  function verdictText(a){
    if(a.peak<=1) return "Ruhig — aktuell keine Wetterwarnung in den nächsten 3 Tagen.";
    const when=fmtWhen(a.peakTime), lbl=a.peakLabel, advice=HAZ_ADVICE[lbl]||"";
    const kind=a.peak===4?" (Unwetter)":"";
    return `${lbl}${kind} — Schwerpunkt ${when}.${advice?" "+advice:""}`;
  }

  // ---------- Open-Meteo: Modell-Spalten ----------
  // Mit models=... liefert Open-Meteo jede Variable PRO MODELL (weather_code_icon_seamless
  // usw.) statt der Kombination. Der Kern rechnet auf der Kombination; die
  // Modell-Spalten sind nur fuer den Konsens. normalizeFc() stellt die Kombi-
  // Spalten wieder her (Standard = erstes Modell, icon_seamless). Vorhandene
  // Basiswerte und die Modell-Spalten fuer Konsens und Trends bleiben erhalten.
  function normalizeFc(fc, models){
    // Reine Logik liegt im Rechen-Kern (forecast.js), dort getestet.
    return FS.normalizeFc(fc, models||MODELS);
  }

  // ---------- Konsens (mehrere Modelle) ----------
  // Kein eigener Abruf mehr: der Haupt-Call in loadOne() laedt die
  // weather_code_*-Spalten aller Modelle gleich mit (models=...). Gezaehlt wird
  // wie bisher in forecast.js (FS.stormVotes): nur ab der aktuellen Stunde,
  // null-Werte aussen vor, fehlende Modellreihen zaehlen nicht mit.
  function votesFrom(fc){
    const h=(fc&&fc.hourly)||{};
    if(!FS||!Array.isArray(h.time)||!h.time.length) return null;
    return FS.stormVotes(h,nowIndex(h.time,fc),MODELS);
  }

  // ---------- Trend ab Tag 5 (Mittelkurs, keine Ampel) ----------
  // Eigener, kleiner Abruf (nur daily, zwei Modelle — unter 1 kB). Der
  // Haupt-Abruf bleibt bei 4 Tagen: wuerde man forecast_days hochsetzen,
  // kaemen 288 Stunden hourly dazu (~50 kB) fuer eine Zeile, die man selten liest.
  // Scheitert dieser Abruf, fehlt nur die Trend-Leiste — die Ampel ist fertig,
  // bevor sie hier anliegt, und darf fuer den Kurs nicht auf Fehler stehen.
  function trend(loc){
    const p=new URLSearchParams({latitude:loc.lat,longitude:loc.lon,
      // weather_code liefert Symbol und Wort pro Tag, precipitation_probability_max
      // die Regen-Prozentzahl. Beide als DAILY-Feld: ein hourly-Zusatz haette 288
      // Stundenwerte (~7 kB) gekostet, die Daily-Felder zusammen rund 350 B.
      daily:"temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code,precipitation_probability_max",
      models:TREND_MODELS.join(","),
      forecast_days:String(TREND_BIS+1),timezone:"auto"});
    return fetchT(`${FC}?${p}`).then(r=>{ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
      .then(j=>normalizeFc(j,TREND_MODELS))
      .catch(()=>null);
  }

  // ---------- Amtliche DWD-Warnungen (Bright Sky) ----------
  function alerts(loc) {
    return fetch(`https://api.brightsky.dev/alerts?lat=${loc.lat}&lon=${loc.lon}&tz=Europe/Berlin`,
      { signal: AbortSignal.timeout(12000) })
      .then(r => {
        if (!r.ok) throw new Error('Fetch failed');
        return r.json();
      })
      // Normalisiert wird in forecast.js (dwdAlerts). Eine unbrauchbare Antwort
      // wirft dort und landet im catch: "gerade nicht abrufbar" statt "keine Warnung".
      .then(j => FS.dwdAlerts(j))
      .catch(() => ({ level: 0, items: [], unknown: true }));
  }

  // ---------- Rendering ----------
  async function loadOne(loc){
    const el=document.getElementById("card-"+cssId(loc));
    if(!el) return;
    const hadData=!!el.querySelector("[data-det]");
    el.querySelectorAll(".refresh-note").forEach(n=>n.remove());
    el.classList.add("loading");
    try{
      const p=new URLSearchParams({latitude:loc.lat,longitude:loc.lon,
        hourly:"temperature_2m,precipitation,precipitation_probability,cape,wind_gusts_10m,weather_code,snowfall,visibility",
        minutely_15:"precipitation",
        current:"temperature_2m,apparent_temperature,relative_humidity_2m,wind_gusts_10m,weather_code,is_day",
        daily:"weather_code,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,temperature_2m_max,temperature_2m_min,sunrise,sunset",
        models:MODELS.join(","),   // Modell-Spalten fuer den Gewitter-Konsens — derselbe Abruf
        timezone:"auto",forecast_days:"4"});   // 4 Tage, damit ab jetzt volle 72 Std abgedeckt sind
      // trend() faengt eigene Fehler selbst ab (-> null), reisst also die Karte nicht.
      const [r, dwd, tr]=await Promise.all([ fetchT(`${FC}?${p}`), alerts(loc), trend(loc) ]);
      if(!r.ok) throw new Error("HTTP "+r.status);
      const fc=await r.json();
      const norm=normalizeFc(fc);
      const a=FS.analyze(norm, nowIndex((norm.hourly&&norm.hourly.time)||[],fc));
      const con=votesFrom(fc);
      // Nach dem Aussenda abruf kann der Ort zwischenzeitlich entfernt worden sein.
      if(!locations.some(l=>id(l)===id(loc))) return;
      paintCard(el, loc, a, dwd, con, norm, tr);
      stampUpdate();
    }catch(e){
      console.error("SelfStorm:",e);
      if(!locations.some(l=>id(l)===id(loc))) return;
      if(!hadData){
        const collapsed=el.classList.contains("collapsed");
        el.className="card lv-0 failed"+(collapsed?" collapsed":"");
        cardLevels.set(id(loc),0); cardPeak.delete(id(loc)); setAlertStatus(); applySort();
        el.innerHTML=statusHtml(loc,0,null,false)+cardHeadHtml("Daten nicht abrufbar",null,null,false)+
          `<div class="err">Konnte die Wetterdaten gerade nicht laden. Später erneut „Aktualisieren".</div>`;
        attachCardControls(el,loc);
      }else{
        el.classList.remove("loading");
        el.querySelectorAll(".refresh-note").forEach(n=>n.remove());
        const note=document.createElement("div");
        note.className="refresh-note err";
        note.textContent="Aktualisieren gerade nicht möglich. Die bisher angezeigten Wetterdaten bleiben stehen.";
        const status=el.querySelector(".status");
        if(status) status.insertAdjacentElement("afterend",note); else el.appendChild(note);
      }
    }
  }

  function paintCard(el, loc, a, dwd, con, norm, tr){
    const collapsed=el.classList.contains("collapsed");
    const detailsOpen=el.querySelector("[data-det]")?.getAttribute("aria-pressed")==="true";
    // Eine Gefahr, ein Beginn: summaryPeak (forecast.js) waehlt die hoechste
    // amtliche Warnung mit ihrem EIGENEN Beginn — oder die modellbasierte
    // Spitze, wenn sie hoeher ist. Name und Zeit im Fazit und Heute-Band
    // gehoeren so zu derselben Meldung.
    const sum=FS.summaryPeak(a, dwd, norm&&norm.utc_offset_seconds), lvl=sum.lvl;
    const verdict=sum.official
      ? `Amtliche Warnung: ${escapeHtml(sum.label)} — Hinweise im Kasten oben.`
      : verdictText(a);
    el.className="card lv-"+lvl+(collapsed?" collapsed":"");
    cardLevels.set(id(loc),lvl);
    cardPeak.set(id(loc),{lvl,cid:cssId(loc),name:loc.name, label:sum.label, time:sum.time});
    setAlertStatus(); applySort();
    // Einfach zuerst: Ampel, amtliche Warnung, Fazit, Regen gleich, 3-Tage-Ampel.
    // Kurven und Zahlen erst nach „Mehr anzeigen“.
    warnData.set(id(loc),{loc,dwd});
    el.innerHTML=statusHtml(loc, lvl, a, false)+dwdHtml(dwd, loc)+cardHeadHtml(verdict, a, norm, false)+nowcastHtml(norm)
      +outlookSec(a, dwd, norm)
      +trendSec(loc, tr)
      +`<div class="more"${detailsOpen?"":" hidden"}>${trendHtml(a, norm, loc)}${sparkSection(norm)}${sunWindHtml(norm)}${detailsHtml(norm, a, con, dwd)}</div>`
      +detailsFooterHtml(detailsOpen);
    attachCardControls(el,loc);
    el.querySelectorAll("[data-spk]").forEach(wireSpark);
    el.querySelectorAll("[data-trend]").forEach(wireTrend);
    wireTrv(el);
    const tg=el.querySelector("[data-det]");
    if(tg) tg.onclick=()=>{
      const open=tg.getAttribute("aria-pressed")==="true";
      tg.setAttribute("aria-pressed",String(!open));
      const dd=el.querySelector(".more"); if(dd) dd.hidden=open;
      const lb=tg.querySelector("[data-lbl]"); if(lb) lb.textContent=open?"Mehr anzeigen":"Weniger anzeigen";
    };
  }

  // Das Ampelwort ist nicht mehr lokal: es kommt als LVWORD aus forecast.js.
  // WMO-Wettercode → Symbol und Wort für „jetzt“: liegt im Kern (FS.wmoText),
  // damit die „Jetzt“-Zeile und die Tageskarten in trend.js dasselbe Wort meinen.
  function wmoText(code, day){ return FS.wmoText(code, day); }

  // Gefahren-Chips nur, wenn es wirklich etwas gibt
  function chipsHtml(a){
    const groups=[...a.groupLv.entries()].sort((x,y)=>y[1]-x[1]);
    if(!groups.length) return "";
    return `<div class="chips" style="margin-top:9px">`
      +groups.map(([g,glv])=>`<span class="rchip ${glv>=3?"high":"mid"}">${groupChip(g)}${GROUP_NAME[g]||escapeHtml(g)}</span>`).join("")+`</div>`;
  }

  // Boegen: eigenes Strichzeichen in Textfarbe statt 🌬
  function windIcon(){ return `<span class="ui-i" aria-hidden="true">${UI("wind")}</span>`; }
  // "amtlich" trug ein ⚠ als Textzeichen. Der Block bleibt lesbar, wenn das
  // Zeichen fehlt, und die Warnung selbst steht im Wort — das Bild ist nur die
  // Hand-Marke dafuer, dass sie vom DWD kommt.
  function amtlichIcon(){ return `<span class="ui-i ui-i-warn" aria-hidden="true">${UI("gefahr")}</span>`; }
  function amtlichText(){ return amtlichIcon()+" amtlich:"; }

  // „Jetzt“-Zeile: Temperatur, Wetter, gefühlt, Böen
  function nowLineHtml(fc){
    const c=fc&&fc.current; if(!c) return "";
    const code=finiteNum(c.weather_code), day=c.is_day==null?1:c.is_day;
    // wmoText liefert bei fehlendem/ungueltigem Code den neutralen Strich
    // („—“, leeres Wort) — null, leerer String und Arrays sind kein Code 0.
    const [ic,txt]=wmoText(code, day);
    // Gleiches Symbol wie die Tageskarten — eigene SVGs statt Emoji, damit es
    // auf jedem Gerat dieselben Farben zeigt (wxicons.js). Nur ein gueltiger
    // Code (Wort vorhanden) bekommt ein Bild; sonst steht der Strich dort und
    // kein Symbol wird geraten. Die Zahlen bleiben ein Strich, statt 0 Grad
    // oder 0 km/h zu behaupten.
    const WX=(typeof SelfStormWx!=="undefined")?SelfStormWx:null;
    const sym=(WX&&WX.icon&&txt!=="")?WX.icon(code,day):ic;
    return `<div class="now-line">
      <span class="now-temp">${formatNum(c.temperature_2m,"°")}</span>
      <span class="now-wx">${sym}${txt}</span>
      <span class="now-x">gefühlt ${formatNum(c.apparent_temperature,"°")}</span>
      <span class="now-x">${windIcon()}${formatNum(c.wind_gusts_10m," km/h")}</span>
    </div>`;
  }

  // Klarer Blickfang: Status-Leiste (Lampe + Stufe + Ort) ganz oben in der Karte.
  function statusHtml(loc, lv, a, loading){
    const col=a?scoreColor(a.score,lv):"#5f6f85";
    const word=loading?"Lädt …":a?lvWord(lv):"Keine Daten";
    const bg=a?`background:color-mix(in srgb, ${col} 12%, transparent)`:"";
    const glow=a?`;box-shadow:0 0 10px ${col}`:"";
    return `<div class="status" style="${bg}">
        <span class="lamp" style="background:${col}${glow}" aria-hidden="true"></span>
        <b class="status-word${a?" warning-word":""}" style="color:${col}">${word}</b>
        <span class="status-loc" aria-label="${a?`${escapeHtml(loc.name)}, ${escapeHtml(word)}`:escapeHtml(loc.name)}">${escapeHtml(loc.name)}${loc.sub?`<small>${escapeHtml(loc.sub)}</small>`:""}</span>
        <button class="card-toggle" type="button" data-card-toggle aria-expanded="true" title="Ort einklappen" aria-label="Ort einklappen">−</button>
        ${trvGearHtml()}
        <button class="remove" title="Ort entfernen" aria-label="Ort entfernen" data-x>✕</button>
      </div>`;
  }

  // Klartext-Fazit + Gefahren-Chips. Zahlen stehen nur noch in den Details.
  function cardHeadHtml(verdict, a, fc, loading){
    return `<div class="card-head">
        <div class="loc-main">
          ${loading?"":nowLineHtml(fc)}
          <div class="verdict">${loading?`<span class="spin"></span> Lade Wetterdaten…`:verdict}</div>
          ${a?chipsHtml(a):""}
        </div>
      </div>`;
  }

  // Risikoverlauf als Farbverlaufsband ueber 3 Tage (statt Tagesraster)
  // Risiko-Ausblick: drei 24-Stunden-Fenster als Kacheln
  function outlookHtml(a){
    if(!a.windows||!a.windows.length) return "";
    const name=w=>w.from===0?"Nächste 24 Std":`In ${w.from}–${w.to} Std`;
    // Zeichen fuer die Gefahr, die am hoechsten bewertet. Das Wort (z. B.
    // "Gewitter") ist kein Gruppen-Schluessel: erst ueber HAZ_CAT in die
    // Kategorie (1-7), dann ueber CAT_GROUP in die Gruppen-ID ("gth" ...).
    // Ein unbekanntes Wort faellt wie bisher auf amtlichIcon zurueck.
    const icon=l=>{ const g=FS&&FS.CAT_GROUP?FS.CAT_GROUP[HAZ.HAZ_CAT[l]||0]:0; return g?groupChip(g):amtlichIcon(); };
    return `<div class="outlook">${a.windows.map(w=>{
      const col=scoreColor(w.score,w.peak);
      return `<div class="ol-item">
        <div class="ol-h">${name(w)}</div>
        <div class="ol-row"><span class="ol-lamp" style="background:${col}" aria-hidden="true"></span>
          <span class="ol-word" style="color:${col}">${lvWord(w.peak)}</span></div>
        <div class="ol-s">${w.peak>=2?`${w.official?amtlichText():icon(w.peakLabel)} ${escapeHtml(w.peakLabel)} · ab ${fmtShort(w.peakTime)}`:"keine Gefahr in Sicht"}</div>
      </div>`; }).join("")}</div>`;
  }
  // Amtliche DWD-Warnungen in die 3-Tage-Ampeln einrechnen: forecast.js (mergeDwd)
  function outlookSec(a, dwd, fc){
    const o=outlookHtml({...a, windows:mergeDwd(a.windows||[], dwd, fc&&fc.utc_offset_seconds)}); if(!o) return "";
    return `<div class="sec"><div class="sec-h"><span>Die nächsten 3 Tage</span><span></span></div>${o}</div>`;
  }
  function fmtShort(t){ if(!t) return ""; const d=new Date(t); return WD[d.getDay()]+" "+t.slice(11,13)+" Uhr"; }

  // ---------- Trend-Sektion ab Tag 5: Mittelkurs, ganz bewusst OHNE Ampel ----------
  // Keine Stufe, keine Stufenfarbe, kein Warnwort — die Ampel endet bei 72 Stunden.
  // Die Sektion ist in fuenf Lesarten baubar (A–E); gezeichnet wird in trend.js
  // (ohne DOM, in Node getestet: tests/trend.cjs). Alle fuenf brauchen ausschliesslich
  // die bereits vorhandenen Trend-Tage — die Ansicht "Gegen die Mitte" rechnet ihren
  // Schatten aus denselben acht Tagen und kostet deshalb weder Abruf noch neue
  // Datenquelle. Hier bleibt nur der Umschalter:
  //   • ⚙ im Karten-Kopf -> Popup, Auswahl gilt fuer alle Orte
  //   • die Wahl liegt im localStorage und ueberlebt das naechste Oeffnen
  //   • Standard ist K (Tageskarten). Eine fruehere Wahl, die es nicht mehr
  //     gibt (A–J), faellt beim naechsten Oeffnen auf K zurueck.
  const TRV_KEY="selfstorm.trendview.v1";
  const TR=window.SelfStormTrend;
  if(!TR) console.error("SelfStorm: trend.js fehlt — ohne Trend-Ansichten keine „So geht es weiter“-Zeile");
  // Eine Karte, ein Kurs: der Kontext haelt die Tage. Der Umschalter tauscht nur
  // den Koerper aus — die Ampel und ein geoeffnetes „Mehr anzeigen“ bleiben
  // unberuehrt.
  const trendCtx=new Map();
  let trv=TR?TR.STANDARD:"K";
  try{ const v=localStorage.getItem(TRV_KEY); if(TR&&TR.isAnsicht(v)) trv=v; }catch(e){}

  function trvRepaint(card){
    const c=trendCtx.get(card.dataset.key), sec=card.querySelector(".tr-sec"), body=card.querySelector(".tr-body");
    if(!body||!c||!TR) return;
    body.innerHTML=TR.body(trv,c);
    // Die Ansicht steckt auch am Container (CSS und tests/render.cjs lesen sie
    // dort) — der Koerper wird ausgetauscht, der Container nicht.
    if(sec){
      sec.dataset.trv=trv;
      const note=sec.querySelector(".tr-note");
      if(note) note.textContent=TR.notiz(trv,c);
    }
    card.querySelectorAll(".trv-pick").forEach(b=>b.setAttribute("aria-checked",String(b.dataset.trv===trv)));
  }
  function trvSet(v){
    if(!TR||!TR.isAnsicht(v)||v===trv) return;
    trv=v;
    try{ localStorage.setItem(TRV_KEY,v); }catch(e){}
    document.querySelectorAll(".card").forEach(trvRepaint);
  }
  // ⚙ im Karten-Kopf. Es gehoert in die Status-Leiste, weil die Antwort auf allen
  // Karten gleich ist: ein Zahnrad pro Karte, eine gemeinsame Auswahl. Ohne
  // trend.js (Skript fehlt) bleibt der Knopf weg — ein Knopf ohne Wirkung ist
  // schlechter als kein Knopf.
  function trvGearHtml(){
    if(!TR) return "";
    return `<span class="trv-wrap">
        <button class="iconbtn trv-gear" type="button" data-trv-gear aria-haspopup="true" aria-expanded="false"
                title="Ansicht für „So geht es weiter” wählen" aria-label="Ansicht für die Trend-Zeile wählen">${uiSpan("zahnrad")}</button>
        <div class="trv-menu" data-trv-menu role="menu" hidden></div>
      </span>`;
  }
  // ⚙ + Popup. Zwei Karten heissen dasselbe Zahnrad, verdrahtet wird es pro Karte;
  // die Auswahl ist bewusst global (eine App, eine Lesart).
  function wireTrv(el){
    const gear=el.querySelector("[data-trv-gear]"), menu=el.querySelector("[data-trv-menu]");
    if(!gear||!menu||!TR) return;
    menu.innerHTML=TR.menu(trv);
    const auf=()=>{ menu.hidden=false; gear.setAttribute("aria-expanded","true");
      const s=menu.querySelector('[aria-checked="true"]')||menu.querySelector("button"); if(s) s.focus(); };
    const zu=()=>{ menu.hidden=true; gear.setAttribute("aria-expanded","false"); };
    gear.onclick=e=>{ e.stopPropagation(); menu.hidden?auf():zu(); };
    menu.addEventListener("click",e=>{
      const b=e.target.closest(".trv-pick"); if(!b) return;
      zu(); trvSet(b.dataset.trv);
    });
    menu.addEventListener("keydown",e=>{ if(e.key==="Escape"){ zu(); gear.focus(); } });
    document.addEventListener("click",e=>{ if(!menu.hidden&&!menu.contains(e.target)&&e.target!==gear) zu(); });
  }

  function trendSec(loc, tr){
    if(!TR) return "";
    const tage=FS.trendDays(tr&&tr.daily,TREND_MODELS,TREND_VON,TREND_BIS);
    if(tage.length<3) return "";   // zu wenig Kurs fuer eine Aussage
    const c={tage,modelle:TREND_MODELS,von:TREND_VON,bis:TREND_BIS};
    trendCtx.set(id(loc),c);
    return TR.render(trv,c);
  }

  // Risikoverlauf ab jetzt als Farbverlaufsband, mit 24/48-Std-Marken und Werten beim Drüberfahren
  function trendHtml(a, fc, loc){
    const hs=a.hours; if(!hs||hs.length<3) return "";
    const n=hs.length, W=400, H=64;
    const X=k=>k/(n-1)*W, Y=v=>H-6-v*(H-16);
    const line=smoothPath(hs.map((x,k)=>[X(k),Y(x.score/100)]));
    const area=line+` L${W},${H} L0,${H} Z`;
    const col=v=>lvCol(scoreLevel?scoreLevel(v):0);
    // Farbbaender hinter der Kurve: die Höhe ist ab jetzt die Ampelstufe und
    // keine 0-100-Zahl mehr. Dieselben Schwellen wie im Tooltip-Word (35/55/75),
    // nur sichtbar - beschriftet mit lvWord(), also mit dem Ampelwort selbst.
    const by=s=>Y(s/100);
    const zone=(hi,lo,c,o)=>`<rect x="0" y="${by(hi).toFixed(1)}" width="${W}" height="${(by(lo)-by(hi)).toFixed(1)}" fill="${c}" opacity="${o}"/>`;
    const bands=`<rect x="0" y="0" width="${W}" height="${by(75).toFixed(1)}" fill="${lvCol(4)}" opacity=".1"/>`
      +zone(75,55,lvCol(3),.07)+zone(55,35,lvCol(2),.06);
    // Farbe der Zone oberhalb der Schwelle: 75 -> Unwetter, 55 -> Warnung
    const tc=s=>lvCol(scoreLevel?scoreLevel(s):(s>=75?4:3));
    const thr=(s,w,seite)=>`<span class="tb-line" style="top:${(by(s)/H*100).toFixed(2)}%;border-color:${tc(s)}"></span>`
      +`<span class="tb-thr${seite?' '+seite:''}" style="top:${(by(s)/H*100).toFixed(2)}%;color:${tc(s)}">${w}</span>`;
    // Die zwei Schwellen sind im 64px-Diagramm nur ~10px auseinander: ohne
    // Seitentausch (75 links, 55 rechts) stuenden sich die Woerter im Weg.
    const thrs=thr(75,escapeHtml(lvWord(4)),"l")+thr(55,escapeHtml(lvWord(3)));
    const gm="tg-"+cssId(loc), maxS=Math.max(...hs.map(x=>x.score));
    // Linienfarbe folgt dem Wert der jeweiligen Stunde
    const stops=hs.map((x,k)=>`<stop offset="${(k/(n-1)).toFixed(4)}" stop-color="${col(x.score)}"/>`).join("");
    const peakLbl=a.peakTime?("Spitze: "+fmtWhen(a.peakTime)):"durchgehend ruhig";
    const marks=[24,48].filter(k=>k<n-1).map(k=>`<line x1="${X(k).toFixed(1)}" y1="0" x2="${X(k).toFixed(1)}" y2="${H}" stroke="rgba(157,189,208,.28)" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`).join("");
    let ax=`<span style="left:0;transform:none">jetzt</span>`;
    [24,48].forEach(k=>{ if(k<n-4) ax+=`<span style="left:${(k/(n-1)*100).toFixed(2)}%">+${k} Std</span>`; });
    ax+=`<span style="right:0;left:auto;transform:none">${fmtShort(hs[n-1].time)}</span>`;
    // Stufe mitgeben: der Tooltip zeigt das Ampelwort, nicht die 0-100-Zahl
    const data=escapeHtml(JSON.stringify(hs.map(x=>[x.time,x.score,x.lv>=2?x.label:"",x.lv])));
    return `<div class="sec trend">
      <div class="sec-h"><span>Risiko-Verlauf · 3 Tage</span><span>${peakLbl}</span></div>
      <div class="trend-box" data-trend="${data}">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
          <defs>
            <linearGradient id="${gm}-a" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="${col(maxS)}" stop-opacity=".28"/><stop offset="1" stop-color="${col(maxS)}" stop-opacity="0"/>
            </linearGradient>
            <linearGradient id="${gm}" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient>
          </defs>
          ${bands}
          ${marks}
          <path d="${area}" fill="url(#${gm}-a)"/>
          <path d="${line}" fill="none" stroke="url(#${gm})" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        </svg>
        ${thrs}
        <div class="spk-cur" hidden><i></i><span></span></div>
      </div>
      <div class="trend-ax">${ax}</div>
    </div>`;
  }
  function wireTrend(box){
    const rows=JSON.parse(box.dataset.trend), n=rows.length, cur=box.querySelector(".spk-cur"), dot=cur.querySelector("i"), lab=cur.querySelector("span");
    const show=e=>{
      const r=box.getBoundingClientRect(), k=Math.max(0,Math.min(n-1,Math.round((e.clientX-r.left)/r.width*(n-1)))), row=rows[k];
      const x=k/(n-1)*100, y=(64-6-row[1]/100*48)/64*100;
      const lv=row[3]|0, wc=lvCol(lv);
      cur.hidden=false; cur.style.left=x+"%"; dot.style.top=y+"%"; dot.style.background=wc;
      lab.innerHTML=`<b>${fmtShort(row[0])}</b> · <b style="color:${wc}">${lvWord(lv)}</b>${row[2]?" · "+escapeHtml(row[2]):""}`;
      lab.style.transform=`translateX(${x>70?"-100%":x<30?"0":"-50%"})`;
    };
    box.addEventListener("pointermove",show); box.addEventListener("pointerdown",show);
    box.addEventListener("pointerleave",()=>{ cur.hidden=true; });
  }

  // Zusätzliche genaue Zahlenangaben (nur via "Details anzeigen")
  // Modell-Vergleich und Vertrauen — steht jetzt in den Details
  function trustHtml(con, dwd){
    const hasDwd=dwd&&dwd.items&&dwd.items.length>0;
    let confTxt="", modelTxt;
    if(!con||!con.total) modelTxt="Modell-Vergleich nicht verfügbar";
    else {
      const strong=con.warn===0||con.warn===con.total;
      confTxt=strong?"hoch":"mittel";
      modelTxt=con.warn===0
        ? `keines der ${con.total} Modelle sieht Gewitter`
        : con.warn===con.total
          ? `alle ${con.total} Modelle sehen Gewitter`
          : `${con.warn} von ${con.total} Modellen sehen Gewitter`;
      if(con.warn>0&&con.day) modelTxt+=` (ab ${fmtWhen(con.day)})`;
    }
    return `<div class="trust"><span class="dot"></span>`
      +(confTxt?`<b>Vertrauen: ${confTxt}</b> · `:"")
      +modelTxt+` · ${(!dwd || dwd.unknown) ? 'Amtliche Warnungen nicht abrufbar' : (hasDwd ? 'amtliche Warnung liegt vor' : 'keine amtliche Warnung')}</div>`;
  }
  function detailsFooterHtml(open=false){
    return `<div class="det-foot">
      <button class="det-toggle" data-det aria-pressed="${open}"><span class="sw"></span> <span data-lbl>${open?"Weniger anzeigen":"Mehr anzeigen"}</span></button>
      <span class="det-hint">Verlauf, Temperatur, Wind &amp; Zahlen</span></div>`;
  }
  function detailsHtml(fc, a, con, dwd){
    const d=fc&&fc.daily, c=fc&&fc.current;
    const r1=v=>{ const n=finiteNum(v); return n==null?"—":Math.round(n); };
    const sum3=v=>{ if(!Array.isArray(v)) return null; const a=[0,1,2].map(i=>finiteNum(v[i]));
      return a.every(x=>x!=null)?a.reduce((s,x)=>s+x,0):null; };
    const max3=v=>{ if(!Array.isArray(v)) return null; const a=[0,1,2].map(i=>finiteNum(v[i]));
      return a.every(x=>x!=null)?Math.max(...a):null; };
    const serie=key=>{ const h=fc&&fc.hourly; if(!h||!Array.isArray(h[key])) return false;
      const start=Number.isFinite(a.i0)?a.i0:0;
      return h[key].slice(start,start+72).some(v=>finiteNum(v)!=null); };
    const rainTotal=sum3(d&&d.precipitation_sum), rainProb=max3(d&&d.precipitation_probability_max);
    const vis=finiteNum(a.minVis), temp=finiteNum(c&&c.temperature_2m), humidity=finiteNum(c&&c.relative_humidity_2m);
    const items=[
      ["Böen", serie("wind_gusts_10m")?formatNum(a.maxGust," km/h"):"—", "max. in 3 Tagen"],
      ["Niederschlag", serie("precipitation")?formatNum(a.maxPr1h," mm"):"—", "stärkste Stunde"],
      ["Regen gesamt (3 T.)", rainTotal==null?"—":r1(rainTotal)+" mm",""],
      ["Regenwahrsch. (3 T.)", rainProb==null?"—":r1(rainProb)+" %",""],
      ["CAPE", serie("cape")?formatNum(a.maxCape," J/kg"):"—", "max. Gewitter-Energie"],
      ["Temperatur", (finiteNum(a.maxTemp)!=null&&finiteNum(a.minTemp)!=null)?r1(a.maxTemp)+"° / "+r1(a.minTemp)+"°":"—","max / min in 3 Tagen"],
      ["Sicht", vis==null?"—":(vis>0&&vis<5000)?("ab "+r1(vis)+" m"):"gut","schlechteste in 3 Tagen"],
      ["Aktuell", (temp!=null&&humidity!=null)?r1(temp)+"° · "+r1(humidity)+"% Feuchte":"—","gerade gemessen"]
    ];
    return `<div class="sec details">
      <div class="sec-h"><span>Zahlen &amp; Werte</span><span></span></div>
      <div class="det-grid">
        ${items.map(it=>`<div class="det-item"><div class="det-h">${it[0]}</div><div class="det-v">${it[1]}</div>${it[2]?`<div class="det-s">${it[2]}</div>`:""}</div>`).join("")}
      </div>
      ${trustHtml(con,dwd)}
    </div>`;
  }

  const SEV_LABEL={minor:"Wetterwarnung",moderate:"Markante Warnung",severe:"Unwetterwarnung",extreme:"Extreme Unwetterwarnung"};
  function fmtRange(a,b){
    const f=t=>{ if(!t) return ""; const d=new Date(t); return WD[d.getDay()]+" "+d.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}); };
    const s=f(a), e=f(b);
    return (s?("ab "+s):"")+(e?(" bis "+e+" Uhr"):"");
  }
  // Amtliche Meldungen für einen Ort in EINEM Kasten: DWD-Wetterwarnungen
  // plus BBK-Meldungen (Bevölkerungsschutz), deren Warngebiet den Ort enthält.
  const BBK_SEV={Minor:"minor",Moderate:"moderate",Severe:"severe",Extreme:"extreme"};
  const BBK_WORD={Minor:"gering",Moderate:"mäßig",Severe:"erheblich",Extreme:"extrem"};
  function bbkFor(loc){
    const all=window.SelfStormBbk, geo=window.BbkGeo;
    if(!Array.isArray(all)||!geo||typeof geo.matches!=="function") return [];
    try{ return geo.matches(all, loc.lon, loc.lat); }catch(e){ return []; }
  }
  // Ein Kasten fuer alle amtlichen Meldungen eines Ortes: DWD-Wetterwarnungen
  // und BBK-Meldungen (Bevölkerungsschutz), deren Warngebiet den Ort enthält.
  //
  // BEIDE Quellen kommen zuerst in eine gemeinsame Form und werden dann von
  // forecast.js (combineAlerts) zusammengefasst. Das ist nötig, weil der DWD
  // ein und dieselbe Lage oft in zwei Portionen liefert — etwa Nebel
  // 21:00–00:00 und 00:00–06:00 Uhr mit wortgleichem Hinweis — und die BBK
  // denselben Vorfall zusätzlich melden kann. Zwei Zeilen mit identischem Text
  // lesen sich wie ein Anzeigefehler, obwohl beide Meldungen echt sind.
  function dwdHtml(dwd, loc){
    const dItems=(dwd&&!dwd.unknown&&dwd.items)||[];
    const gemeldete=[
      ...dItems.map(it=>({label:cap(it.event), sev:it.sev, onset:it.onset, expires:it.expires,
                          text:it.instruction||"", quelle:"dwd"})),
      ...(loc?bbkFor(loc):[]).map(it=>({label:it.title, sev:BBK_SEV[it.severity]||"minor",
                          onset:it.start, expires:it.expires,
                          text:"Bevölkerungsschutz"+(BBK_WORD[it.severity]?" · "+BBK_WORD[it.severity]:""),
                          quelle:"bbk"}))
    ];
    const liste=FS.combineAlerts(gemeldete);
    const fail=(!dwd||dwd.unknown)?'<div class="dwd-time">DWD-Wetterwarnungen gerade nicht abrufbar. <a href="https://warnung.bund.de/meldungen" target="_blank" rel="noopener noreferrer">Warnmeldungen beim BBK prüfen</a></div>':"";
    // Eigener BBK-Fehlzustand (bbk.js setzt window.SelfStormBbkError): DWD kann
    // erfolgreich sein, waehrend BBK fehlt — das darf nicht wie „keine
    // BBK-Meldung“ aussehen. Beim BBK-Erfolg loescht bbk.js das Flag wieder,
    // und das selfstorm:bbk-Event zeichnet den Kasten ohne Fehler neu.
    const bbkFail=window.SelfStormBbkError===true
      ?'<div class="dwd-time">BBK-Meldungen gerade nicht abrufbar. <a href="https://warnung.bund.de/meldungen" target="_blank" rel="noopener noreferrer">Warnmeldungen beim BBK prüfen</a></div>':"";
    if(!liste.length) return `<div data-warn>${fail?`<div class="dwd">${fail}</div>`:""}${bbkFail?`<div class="dwd">${bbkFail}</div>`:""}</div>`;
    const head=`Amtliche Warnung${liste.length>1?"en":""}${dwd&&dwd.cell&&dItems.length?` · ${escapeHtml(dwd.cell)}`:""}`;
    const bbkLink='<div class="dwd-instr"><a href="https://warnung.bund.de/meldungen" target="_blank" rel="noopener noreferrer">Originalmeldung und Handlungsempfehlungen (BBK)</a></div>';
    const zeilen=liste.map(it=>{
      // Warum der Zeitraum länger ist als eine einzelne Meldung: beim Drüberfahren.
      const grund=it.anzahl>1?` title="${escapeHtml(it.anzahl+" Meldungen derselben Lage sind hier zu einem Zeitraum zusammengefasst")}"`:"";
      if(it.quelle==="bbk")
        return `<div class="dwd-item bbk sev-${it.sev}"${grund}>
        <div class="dwd-ev">${escapeHtml(it.label)} <span class="dwd-sev">${escapeHtml(it.text)}</span></div>
        <div class="dwd-time">${fmtRange(it.onset,it.expires)}</div>${bbkLink}</div>`;
      return `<div class="dwd-item${it.bbk?" auch-bbk":""} sev-${it.sev}"${grund}>
        <div class="dwd-ev">${escapeHtml(it.label)} <span class="dwd-sev">${SEV_LABEL[it.sev]||"Warnung"}</span></div>
        <div class="dwd-time">${fmtRange(it.onset,it.expires)}</div>
        ${it.text?`<div class="dwd-instr">${escapeHtml(it.text)}</div>`:""}${it.bbk?bbkLink:""}</div>`;
    }).join("");
    return `<div data-warn><div class="dwd"><div class="dwd-h">${head}</div>${zeilen}${fail}${bbkFail}</div></div>`;
  }
  // Kommen die BBK-Daten nach den Wetterdaten an, nur den Warnkasten jeder Karte neu zeichnen.
  const warnData=new Map();
  window.addEventListener("selfstorm:bbk",()=>{
    warnData.forEach(({loc,dwd})=>{
      const box=document.querySelector("#card-"+cssId(loc)+" [data-warn]");
      if(box) box.outerHTML=dwdHtml(dwd, loc);
    });
  });

  // ---------- Detail: Nowcast, Kurven, Kacheln ----------
  function nowIndex(times,fc){ return FS?FS.nowIndex(times,Date.now(),fc&&fc.utc_offset_seconds):0; }

  function nowcastHtml(fc){
    const m=fc&&fc.minutely_15; if(!m||!m.time) return "";
    const t=m.time, prA=m.precipitation, i0=nowIndex(t,fc), end=Math.min(i0+8,t.length);
    // Fehlende Werte (null) bleiben null: sie zaehlen weder als Regen noch als
    // Trockenheit. Ein einzelner fehlender Wert bricht den Nowcast nicht ab —
    // es wird mit den gueltigen Werten weitergerechnet und die Luecken werden
    // im Text und im Diagramm klar gekennzeichnet. Nur wenn gar kein einziger
    // gueltiger Wert da ist, bleibt "Minutenwerte nicht verfügbar".
    const slice=[];
    for(let i=i0;i<end;i++){
      slice.push(Array.isArray(prA)?finiteNum(prA[i]):null);
    }
    if(!slice.length) return "";
    const val=slice.filter(v=>v!=null);
    if(!val.length) return `<div class="nowcast dry"><span>Minutenwerte nicht verfügbar</span></div>`;
    const fehlend=slice.length-val.length;
    const hasRain=val.some(v=>v>0.1), rainNow=slice[0]!=null&&slice[0]>0.1;
    // Beginn und Ende zaehlen nur, wenn alle Slots davor lueckenlos bekannt
    // sind — sonst waere die Minutenangabe geraten, weil eine Luecke den
    // tatsaechlichen Beginn oder das Ende verbergen koennte.
    let anfang=-1;
    for(let k=0;k<slice.length;k++){ if(slice[k]==null) break; if(slice[k]>0.1){ anfang=k; break; } }
    let msg;
    if(rainNow){
      let ende=-1;
      for(let k=1;k<slice.length;k++){ if(slice[k]==null) break; if(slice[k]<=0.1){ ende=k; break; } }
      msg=ende>0?`Regen — lässt in ~${ende*15} Min nach`:"Regen — hält vorerst an";
    }else if(anfang>0){
      msg=`Regen in ~${anfang*15} Min`;
    }else if(hasRain){
      msg="Regen — Beginn unsicher";   // Regen ist da, aber hinter einer Luecke
    }else if(fehlend){
      msg="Kein Regen erkennbar";      // unbekannte Slots koennten Regen verbergen
    }else{
      msg="Kein Regen in der nächsten Stunde";
    }
    if(fehlend) msg+=" · Minutenwerte unvollständig";
    // Symbol: eigenes SVG statt Emoji (wxicons.js) — ein Emoji zeichnet das
    // Betriebssystem und erscheint auf manchen Geraten als weisse Umriss-
    // zeichnung. Trockene Stunde: das Symbol des AKTUELLEN Wetters, nicht eine
    // gemalte Sonne — "kein Regen" ist auch bei Nebel wahr, und ein Symbol darf
    // nichts behaupten, das die Daten nicht hergeben. Regenstunde: Regen, denn
    // genau das steht im Text daneben.
    const WX=(typeof SelfStormWx!=="undefined")?SelfStormWx:null;
    const tag=!(fc&&fc.current&&fc.current.is_day===0);
    // Eigene Klasse am Icon: die Nowcast-Zeile enthaelt ausserdem das
    // Balken-Diagramm (.nc-svg), und eine Regel wie ".nowcast svg" wuerde dessen
    // gestreckte Groesse mit zerstoeren.
    const ico=n=>WX&&n!=null?`<span class="nc-i" aria-hidden="true">${WX.icon(n,tag)}</span>`:"";
    // Der aktuelle Wettercode, soweit die Antwort ihn hergibt.
    const jetzt=finiteNum(fc&&fc.current&&fc.current.weather_code);
    if(!hasRain) return `<div class="nowcast dry">${ico(jetzt)}<span>${msg}</span></div>`;
    // Faellt gerade Niederschlag, muss das Symbol Niederschlag zeigen — auch
    // wenn current.weather_code aus einer anderen Modellspur "klar" meldet.
    // Ein Sonnensymbol neben "Regen — haelt vorerst an" wuerde die Aussage der
    // Minutenkurve unterschlagen. Laesst der Regen nach oder kommt er erst,
    // zeigt das Symbol das aktuelle Wetter, weil genau das gerade draussen ist.
    // Codes ab 51 sind Niederschlag (Niesel, Regen, Eis, Schnee, Gewitter).
    const nass=jetzt!=null&&jetzt>=51;
    const icoRegen=rainNow?(nass?jetzt:61):(jetzt==null?61:jetzt);
    const W=100,H=30,bw=W/slice.length,mx=Math.max(0.4,...val);
    let bars=""; slice.forEach((v,k)=>{
      const x=(k*bw+0.4).toFixed(1), w=(bw-0.8).toFixed(1);
      // Unbekannter Slot: gestrichelter Rahmen ueber die volle Hoehe statt
      // Balken — ein fehlender Wert darf nicht wie ein trockener Slot
      // (niedriger Balken) oder wie Regen aussehen.
      if(v==null) bars+=`<rect x="${x}" y="0" width="${w}" height="${H}" fill="none" stroke="currentColor" stroke-dasharray="2 2" opacity=".4"><title>Minutenwert nicht verfügbar</title></rect>`;
      else { const h=Math.max(1.5,v/mx*H); bars+=`<rect x="${x}" y="${(H-h).toFixed(1)}" width="${w}" height="${h.toFixed(1)}" rx="1" fill="url(#ncg)"/>`; }
    });
    return `<div class="nowcast"><div class="nc-msg">${ico(icoRegen)}<span>${msg}</span></div>
      <svg class="nc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bars}</svg>
      <div class="nc-ax"><span>jetzt</span><span>+2 Std</span></div></div>`;
  }

  function smoothPath(p){ let d="M"+p[0][0].toFixed(1)+","+p[0][1].toFixed(1);
    for(let i=0;i<p.length-1;i++){ const a=p[i-1]||p[i],b=p[i],c=p[i+1],e=p[i+2]||c;
      d+="C"+(b[0]+(c[0]-a[0])/6).toFixed(1)+","+(b[1]+(c[1]-a[1])/6).toFixed(1)+" "+(c[0]-(e[0]-b[0])/6).toFixed(1)+","+(c[1]-(e[1]-b[1])/6).toFixed(1)+" "+c[0].toFixed(1)+","+c[1].toFixed(1); }
    return d; }

  // 24-Stunden-Verlauf: volle Breite, Nachtbereiche, Stundenachse, Werte beim Drueberfahren
  function sparkSection(fc){
    const h=fc&&fc.hourly; if(!h||!h.time) return "";
    const i0=nowIndex(h.time,fc), rows=[];
    for(let k=0;k<=24&&i0+k<h.time.length;k++){ const i=i0+k;
      rows.push([h.time[i], num(h.temperature_2m[i]), num(h.precipitation_probability[i]), num(h.precipitation[i])]); }
    if(rows.length<3) return "";
    const n=rows.length, T=rows.map(r=>r[1]), tmin=Math.min(...T), tmax=Math.max(...T), span=Math.max(2,tmax-tmin);
    const W=1000, H=100, X=k=>k/(n-1)*W, Y=v=>14+(1-(v-tmin)/span)*52;   // Kurve im Band 14..66, darunter Regen
    const pts=T.map((v,k)=>[X(k),Y(v)]), line=smoothPath(pts), area=line+` L${W},100 L0,100 Z`;
    const d=fc.daily||{}, days=(d.sunrise||[]).map((sr,j)=>[sr,d.sunset[j]]);
    const isNight=t=>!days.some(([sr,ss])=>sr&&ss&&t>=sr.slice(0,13)&&t<ss.slice(0,13)+":59");
    let night="", bars="";
    rows.forEach((r,k)=>{
      if(isNight(r[0])) night+=`<rect x="${(X(k)-W/(n-1)/2).toFixed(1)}" y="0" width="${(W/(n-1)+.5).toFixed(1)}" height="100" fill="rgba(74,144,217,.07)"/>`;
      if(r[2]>=5){ const bh=r[2]/100*30; bars+=`<rect x="${(X(k)-9).toFixed(1)}" y="${(100-bh).toFixed(1)}" width="18" height="${bh.toFixed(1)}" rx="3" fill="#4a90d9" opacity="${Math.min(.7,.25+r[3]*.25).toFixed(2)}"/>`; }
    });
    const pos=(k,v)=>`left:${(X(k)/W*100).toFixed(2)}%;top:${(Y(v)).toFixed(2)}%`;
    const iMax=T.indexOf(tmax), iMin=T.indexOf(tmin);
    const mark=(k,v,cls)=>`<span class="spk-pt ${cls}" style="${pos(k,v)}"><b>${Math.round(v)}°</b></span>`;
    let ax=""; rows.forEach((r,k)=>{ if(k===0) ax+=`<span style="left:0">jetzt</span>`;
      else if(k%3===0&&k<n-1) ax+=`<span class="${k%6?"h3":""}" style="left:${(X(k)/W*100).toFixed(2)}%">${r[0].slice(11,13)}</span>`; });
    const data=escapeHtml(JSON.stringify(rows.map(r=>[r[0].slice(11,16),Math.round(r[1]*10)/10,Math.round(r[2]),Math.round(r[3]*10)/10])));
    return `<div class="sec"><div class="sec-h"><span>Heute · nächste 24 Stunden</span>
        <span class="spk-leg"><i class="lg-t"></i>Temperatur <i class="lg-r"></i>Regen <i class="lg-n"></i>Nacht</span></div>
      <div class="spk-box" data-spk="${data}" data-min="${tmin}" data-span="${span}">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${night}${bars}
          <path d="${area}" fill="url(#tf)"/>
          <path d="${line}" fill="none" stroke="url(#ts)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
        ${iMax>0?mark(iMax,tmax,"max"):""}${(iMin>0&&iMin!==iMax)?mark(iMin,tmin,"min"):""}
        <span class="spk-pt now" style="${pos(0,T[0])}"><b>${Math.round(T[0])}°</b></span>
        <div class="spk-cur" hidden><i></i><span></span></div>
      </div>
      <div class="spk-ax">${ax}<span style="right:0;left:auto">+24 Std</span></div></div>`;
  }
  function wireSpark(box){
    const rows=JSON.parse(box.dataset.spk), tmin=+box.dataset.min, span=+box.dataset.span, cur=box.querySelector(".spk-cur"),
          dot=cur.querySelector("i"), lab=cur.querySelector("span"), n=rows.length;
    const show=e=>{
      const r=box.getBoundingClientRect(), k=Math.max(0,Math.min(n-1,Math.round((e.clientX-r.left)/r.width*(n-1)))), row=rows[k];
      const x=k/(n-1)*100, y=14+(1-(row[1]-tmin)/span)*52;
      cur.hidden=false; cur.style.left=x+"%"; dot.style.top=y+"%";
      // Gleiches Regenzeichen wie in den Tageskarten: es steht fuer den
      // Niederschlag dieser Stunde. Das mm-Feld dahinter behaelt seinen Text —
      // "0 mm" ist etwas anderes als "nichts", und dafuer waere ein Bild zu viel.
      lab.innerHTML=`<b>${escapeHtml(row[0])}</b> · ${Math.round(row[1])}° · <span class="ui-i" aria-hidden="true">${UI("rain")}</span> ${escapeHtml(row[2])} %${row[3]>0?" · "+row[3]+" mm":""}`;
      lab.style.transform=`translateX(${x>70?"-100%":x<30?"0":"-50%"})`;
    };
    box.addEventListener("pointermove",show);
    box.addEventListener("pointerdown",show);
    box.addEventListener("pointerleave",()=>{ cur.hidden=true; });
  }

  // Sonne & Wind als schmale Zeile
  function sunWindHtml(fc){
    const d=fc&&fc.daily, c=fc&&fc.current;
    if(!d&&!c) return "";
    let sun="";
    if(d&&d.sunrise&&d.sunrise[0]){
      const sr=new Date(d.sunrise[0]).getTime(), ss=new Date(d.sunset[0]).getTime(), now=Date.now();
      let fr=(now-sr)/(ss-sr); const up=fr>=0&&fr<=1; fr=Math.max(0,Math.min(1,fr));
      const bx=8+fr*104, by=30-Math.sin(fr*Math.PI)*22;
      sun=`<div class="sw-item">
        <svg class="sw-sun" viewBox="0 0 120 36" aria-hidden="true">
          <path d="M8 31 Q60 2 112 31" fill="none" stroke="url(#sunA)" stroke-width="2"/>
          ${up?`<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="4.5" fill="#f0b429"/>`
              :`<circle cx="${bx.toFixed(1)}" cy="31" r="3.5" fill="#c9d4e0"/>`}
        </svg>
        <div class="sw-txt"><b>↑ ${d.sunrise[0].slice(11,16)} · ↓ ${d.sunset[0].slice(11,16)}</b><small>Sonne</small></div>
      </div>`;
    }
    let wind="";
    if(c){
      const g=finiteNum(c.wind_gusts_10m), gmax=finiteNum(d&&d.wind_gusts_10m_max?d.wind_gusts_10m_max[0]:null);
      if(g!=null||gmax!=null){
        const shown=g==null?gmax:g, spitze=gmax==null?shown:gmax;
        const fr=Math.min(1,(shown||0)/120), col=spitze>=70?"var(--orange)":spitze>=55?"var(--yellow)":"var(--teal)";
        wind=`<div class="sw-item">
          <div class="sw-bar"><i style="width:${Math.max(3,fr*100).toFixed(0)}%;background:${col}"></i>
            <b style="left:${Math.min(97,spitze/120*100).toFixed(0)}%"></b></div>
          <div class="sw-txt"><b>${g==null?"—":Math.round(g)+" km/h"} · Spitze ${spitze==null?"—":Math.round(spitze)}</b><small>Windböen heute</small></div>
        </div>`;
      }
    }
    const humidity=finiteNum(c&&c.relative_humidity_2m), apparent=finiteNum(c&&c.apparent_temperature);
    const feel=c&&(humidity!=null||apparent!=null)?`<div class="sw-item"><div class="sw-txt"><b>${humidity==null?"—":Math.round(humidity)+" % Luftfeuchte"}</b><small>gefühlt ${apparent==null?"—":Math.round(apparent)+"°"}</small></div></div>`:"";
    return `<div class="sec sw">${sun}${wind}${feel}</div>`;
  }

  function attachRemove(el,loc){
    const b=el.querySelector("[data-x]"); if(b) b.onclick=()=>removeLocation(loc);
  }
  function attachCardControls(el,loc){
    attachRemove(el,loc);
    const b=el.querySelector("[data-card-toggle]");
    if(!b) return;
    const paint=()=>{
      const collapsed=el.classList.contains("collapsed");
      b.textContent=collapsed?"+":"−";
      b.setAttribute("aria-expanded",String(!collapsed));
      const label=collapsed?"Ort einblenden":"Ort einklappen";
      b.title=label; b.setAttribute("aria-label",label);
    };
    b.onclick=()=>{
      const collapsed=el.classList.toggle("collapsed");
      if(collapsed){
        const menu=el.querySelector("[data-trv-menu]");
        if(menu) menu.hidden=true;
        const gear=el.querySelector("[data-trv-gear]");
        if(gear) gear.setAttribute("aria-expanded","false");
      }
      paint();
    };
    paint();
  }

  // ---------- Sortierung ----------
  // "Nach Warnstufe" verschiebt die vorhandenen Karten-Knoten im DOM statt die
  // Liste neu zu bauen - so bleiben geladene Daten und "Mehr anzeigen" erhalten.
  const SKEY="selfstorm.sort";
  let sortLevel=false;
  try{ sortLevel=localStorage.getItem(SKEY)==="level"; }catch(e){}
  function applySort(){
    const cards=[...list.children]; if(cards.length<2) return;
    const by=new Map(cards.map(el=>[el.dataset.key,el]));
    const pos=new Map(locations.map((l,i)=>[id(l),i]));
    const rank=k=>cardLevels.get(k)||0;
    const keys=locations.map(id).filter(k=>by.has(k));
    // Warnstufe absteigend, bei Gleichstand die Reihenfolge, in der die Orte
    // hinzugefuegt wurden. Aus = diese Reihenfolge allein.
    if(sortLevel) keys.sort((a,b)=>(rank(b)-rank(a))||pos.get(a)-pos.get(b));
    keys.forEach(k=>list.appendChild(by.get(k)));
  }
  function syncSortBtn(){
    const b=$("#sort"); if(!b) return;
    b.setAttribute("aria-pressed",String(sortLevel));
    // Kurz, damit der Knopf neben "Aktualisieren" in eine Zeile passt (Handy: 328px).
    // Vollstaendig steht es in aria-label und title.
    b.textContent=sortLevel?"Sortiert: Warnstufe":"Sortieren";
    const voll=sortLevel?"Sortiert nach Warnstufe":"Nach Warnstufe sortieren";
    b.setAttribute("aria-label",voll); b.title=voll;
  }

  function render(){
    const has=locations.length>0;
    emptyState.hidden=has; toolbar.hidden=!has;
    if(mid) mid.classList.toggle("state-empty",!has);
    const hint=$("#hint");
    if(hint) hint.textContent=has?"Weitere Orte? Einfach oben suchen.":"Tipp: Ort oder Postleitzahl, auch mehrere. Beispiele:";
    if(examples) examples.hidden=has||(q.value||"").trim().length>0;
    if(!has){ list.innerHTML=""; exampleChips(); setAlertStatus(); return; }
    // Vorhandene Karten bleiben stehen: nur fehlende Orte neu anlegen und
    // entfernte Orte entfernen. Geladene Daten und aufgeklappte Details gehen
    // so nicht beim Hinzufügen oder Entfernen verloren.
    const vorhanden=new Map([...list.children].map(el=>[el.dataset.key,el]));
    const gewuenscht=new Set(locations.map(id));
    [...list.children].forEach(el=>{ if(!gewuenscht.has(el.dataset.key)) el.remove(); });
    locations.forEach(loc=>{
      if(vorhanden.has(id(loc))) return;
      const el=document.createElement("div");
      el.className="card lv-0 loading";
      el.id="card-"+cssId(loc);
      el.dataset.key=id(loc);
      el.innerHTML=`${statusHtml(loc,0,null,true)}${cardHeadHtml('',null,null,true)}`;
      list.appendChild(el);
    });
    locations.forEach(attachHeadRemove);
    applySort();
  }
  function attachHeadRemove(loc){
    const el=document.getElementById("card-"+cssId(loc)); attachCardControls(el,loc);
  }

  function refreshAll(){
    if(refreshRunning){ refreshQueued=true; return refreshRunning; }
    refreshQueued=false;
    refreshRunning=Promise.all(locations.map(loc=>loadOne(loc))).finally(()=>{
      refreshRunning=null;
      if(refreshQueued){ refreshQueued=false; refreshAll(); }
    });
    return refreshRunning;
  }
  function autoRefresh(){
    if(document.hidden) return;
    refreshAll().catch(()=>{});
  }
  function startAutoRefresh(){
    if(refreshTimer) clearInterval(refreshTimer);
    refreshTimer=setInterval(autoRefresh,AUTO_REFRESH);
  }
  function stampUpdate(){
    const d=new Date();
    updated.textContent="Stand: "+d.toLocaleString("de-DE",{weekday:"short",hour:"2-digit",minute:"2-digit"})+" Uhr";
  }

  // ---------- Favicon- & Titel-Warnstatus ----------
  // Huepfen alle Orte auf Warnung/Unwetter, faerbt sich das Favicon ein und
  // der Tab-Titel bekommt ein Emoji — auch bei im Hintergrund liegenden Tabs.
  // Die Farben der Stufen kommen aus forecast.js (LV_COL) - auch fuer Canvas.
  const TITLE_ICO={2:"🟡 ",3:"🟠 ",4:"🔴 "};
  const BASE_TITLE="SelfStorm — Unwetter-Ampel";
  const cardLevels=new Map();
  // Was die hoechste Stufe an welchem Ort ausloest (Name, Gefahr, Zeitpunkt) -
  // fuer das Heute-Band ueber den Karten.
  const cardPeak=new Map();
  const band=$("#band");
  function setAlertStatus(){
    renderBand();
    let lvl=0; cardLevels.forEach(v=>{ if(v>lvl) lvl=v; });
    let link=document.querySelector('link[rel="icon"]');
    if(!link){ link=document.createElement("link"); link.rel="icon"; document.head.appendChild(link); }
    if(lvl>=2){
      const c=document.createElement("canvas"); c.width=c.height=64; const x=c.getContext("2d");
      x.fillStyle="#0d1117"; x.beginPath(); x.arc(32,32,30,0,Math.PI*2); x.fill();
      x.fillStyle=lvCol(lvl); x.beginPath(); x.arc(32,32,21,0,Math.PI*2); x.fill();
      x.fillStyle="#0d1117"; x.font="bold 28px sans-serif"; x.textAlign="center"; x.textBaseline="middle"; x.fillText("!",32,34);
      link.href=c.toDataURL("image/png");
      document.title=TITLE_ICO[lvl]+BASE_TITLE;
    }else{
      link.href="assets/shield.png";
      document.title=BASE_TITLE;
    }
  }

  // ---------- Heute-Band ----------
  // Ein Streifen ueber den Orten, der die erste Frage beantwortet, bevor man
  // eine einzelne Karte anliest: "muss ich heute irgendwo etwas beachten?"
  // Er zeigt die hoechste Stufe, den Ort dahinter und was die anderen Orte melden.
  function renderBand(){
    if(!band) return;
    const total=locations.length;
    const cnt=[0,0,0,0,0]; let top=null, any=null, known=0;
    cardPeak.forEach(p=>{
      known++; if(!any) any=p;
      if(p.lvl>=0&&p.lvl<=4) cnt[p.lvl]++;
      if(p.lvl>=2&&(!top||p.lvl>top.lvl)) top=p;
    });
    // Ohne Ort oder solange alle Karten noch laden: nichts behaupten.
    if(!total||!known){ band.hidden=true; band.innerHTML=""; return; }
    const head=top||any, lvl=top?top.lvl:1;
    // Die Warnstufe gehört nur den Orten, die sie wirklich haben. Weitere
    // Stufen und noch fehlende Daten stehen in einer eigenen Zeile darunter.
    // Stufe 0 und 1 heissen beide "Ruhig" und bilden daher eine Gruppe.
    const zurHeadStufe=p=>!!p&&(lvl<2?p.lvl<2:p.lvl===lvl);
    const warningNames=locations.filter(l=>zurHeadStufe(cardPeak.get(id(l))));
    const names=warningNames.map((l,i)=>{
      const trenn=i===warningNames.length-1&&i>0?" und ":(i?", ":"");
      return trenn+`<span style="color:${lvCol(lvl)}">${escapeHtml(l.name)}</span>`;
    }).join("");
    const parts=[];
    [4,3,2].forEach(l=>{ if(cnt[l]) parts.push(`<b style="color:${lvCol(l)}">${cnt[l]} ${escapeHtml(lvWord(l))}</b>`); });
    if(cnt[0]+cnt[1]) parts.push(`${cnt[0]+cnt[1]} ruhig`);
    if(known<total) parts.push(`${total-known} ohne Daten`);
    band.hidden=false;
    band.style.setProperty("--c",lvCol(lvl));
    const otherNames=locations.filter(l=>!zurHeadStufe(cardPeak.get(id(l))))
      .map(l=>escapeHtml(l.name));
    band.innerHTML=`<span class="band-lamp" aria-hidden="true"></span>`
      +`<span class="band-main"><b>${escapeHtml(lvWord(lvl))}</b> in ${names}`
      +(otherNames.length?`<span class="band-x"> weitere Orte: ${otherNames.join(", ")}</span>`:"")
      +(top&&top.label?` <span class="band-x">${escapeHtml(top.label)}${top.time?" ab "+fmtShort(top.time):""}</span>`:"")
      +(total>1?`<span class="band-sum">${parts.join(" · ")}</span>`:"")
      +`</span>`
      +(top&&total>1?`<button class="band-go" type="button">zur Karte</button>`:"");
    const go=band.querySelector(".band-go");
    if(go&&top) go.onclick=()=>{
      const el=document.getElementById("card-"+top.cid); if(!el) return;
      const calm=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({behavior:calm?"auto":"smooth",block:"center"});
      el.classList.add("flash"); setTimeout(()=>el.classList.remove("flash"),1400);
    };
  }

  // ---------- Helpers ----------
  function num(v){ return (v==null||isNaN(v))?0:v; }
  // Arrays und leere Strings sind KEIN Zahlenwert: Number([]) und Number("")
  // waeren 0 — fehlende Daten duerfen nicht als 0 Grad, 0 km/h oder Sonne
  // erscheinen.
  function finiteNum(v){ if(v==null||Array.isArray(v)) return null; if(typeof v==="string"&&v.trim()==="") return null; const n=Number(v); return Number.isFinite(n)?n:null; }
  function formatNum(v,unit){ const n=finiteNum(v); return n==null?"—":Math.round(n)+(unit||""); }
  function cssId(loc){ return id(loc).replace(/[^0-9-]/g,"_"); }
  function escapeHtml(s){ return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  function fmtDay(d){ const dt=new Date(d+"T12:00"), t=new Date(); t.setHours(12,0,0,0);
    const diff=Math.round((dt-t)/86400000);
    if(diff===0) return "Heute"; if(diff===1) return "Morgen";
    return WD[dt.getDay()]+" "+dt.getDate()+"."+(dt.getMonth()+1)+"."; }
  function fmtHour(t){ return t.slice(11,16); }
  function fmtWhen(t){ if(!t) return ""; const dt=new Date(t); return WD[dt.getDay()]+" "+dt.getDate()+"."+(dt.getMonth()+1)+". um "+t.slice(11,16)+" Uhr"; }

  // ---------- Events ----------
  $("#add").onclick=()=>search(q.value);
  q.addEventListener("keydown",e=>{ if(e.key==="Enter") search(q.value); });
  // Live-Suche: waehrend des Tippens, nach kurzer Pause - Enter und der
  // "Suchen"-Knopf gehen weiterhin auch.
  let tipp=null;
  q.addEventListener("input",()=>{
    clearTimeout(tipp);
    const t=(q.value||"").trim();
    if(examples) examples.hidden=locations.length>0||t.length>0;
    if(t.length<2){ results.innerHTML=""; return; }
    tipp=setTimeout(()=>search(t),350);
  });
  $("#refresh").onclick=refreshAll;
  const sortBtn=$("#sort");
  if(sortBtn) sortBtn.onclick=()=>{
    sortLevel=!sortLevel;
    try{ localStorage.setItem(SKEY,sortLevel?"level":"added"); }catch(e){}
    syncSortBtn(); applySort();
  };
  syncSortBtn();

  const geoBtn=$("#geo");
  if(geoBtn){
    if(!navigator.geolocation){ geoBtn.style.display="none"; }
    else geoBtn.onclick=()=>{
      geoBtn.disabled=true; geoBtn.textContent="…";
      navigator.geolocation.getCurrentPosition(
        pos=>{ geoBtn.disabled=false; geoBtn.innerHTML=uiSpan("standort");
          addLocation({name:"Mein Standort", lat:+pos.coords.latitude.toFixed(4), lon:+pos.coords.longitude.toFixed(4), sub:""}); },
        ()=>{ geoBtn.disabled=false; geoBtn.innerHTML=uiSpan("standort"); $("#hint").textContent="Standort nicht verfügbar — bitte Ort oder PLZ eingeben."; },
        {enableHighAccuracy:false, timeout:8000, maximumAge:300000}
      );
    };
  }

  // ---------- Init ----------
  render();
  if(locations.length) refreshAll();
  startAutoRefresh();
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden) autoRefresh();
  });
})();

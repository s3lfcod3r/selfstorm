// SelfStorm Trend-Ansichten — „So geht es weiter" (Tag 5–12) in fünf Lesarten.
//
// Reine Funktion: herein kommen die Tage aus forecast.js (trendDays), heraus
// kommt ein HTML-String. Kein DOM, kein fetch, keine Live-API — deshalb in Node
// getestet (tests/trend.cjs) und in app.js nur noch aneinandergereiht.
//
// Was alle fünf Ansichten verbindet: sie zeigen dieselben Zahlen und halten
// dieselben drei Grenzen ein, die diese Sektion von der Ampel unterscheiden:
//   • nur Eis-Töne (self-ice*), NIE eine Farbe der Stufenskala (--self-lv-*)
//   • kein Wort der Stufenskala als Statuswort, keine Stufe, kein Score
//   • keine Schrift unter 11 px (die Größen stehen in index.html, dort .7rem)
// Die Ansichten sind darin verschieden, was ZUERST ins Auge fällt:
//   A Kursband       — eine Fläche über alle Tage, der Kurs als Linie
//   B Zwei Modelle   — ECMWF und GFS als eigene Linien, der Abstand ist die Sache
//   C Gegen die Mitte— grauer Schatten = Median dieser acht Tage (lokal gerechnet)
//   D Kalendermatrix — Werte in zwei Zeilen, kein Diagramm (Standard)
//   E Satz zuerst    — die Aussage in Sprache, der Balken als Beleg
//
// Browser: window.SelfStormTrend  ·  Node: require("./trend.js")
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SelfStormTrend = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const WTD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  // Anzeigename je Modell-Schlüssel. Unbekannte Schlüssel bleiben lesbar, damit
  // eine neue Modellliste nie als Leerraum endet.
  const MODELL_NAME = { ecmwf_ifs025: "ECMWF", gfs_seamless: "GFS", icon_seamless: "ICON", gem_seamless: "GEM" };
  // Modelle uneins? Ab 4 Grad Spreizung beim Tageshoch gilt der Kurs als offen.
  // Sichtbar als gestrichelte Kontur — eine andere Farbe würde nach Stufe aussehen.
  const OFFEN_SPREAD = 4;

  const ANSICHTEN = [
    { id: "A", grp: "Kurs", name: "Kursband", kurz: "Eine zusammenhängende Fläche über alle Tage – der Kurs als Linie statt acht Stäbe." },
    { id: "B", grp: "Kurs", name: "Zwei Modelle", kurz: "ECMWF und GFS als eigene Linien – der Abstand selbst ist die Aussage." },
    { id: "C", grp: "Kurs", name: "Gegen die Mitte", kurz: "Grauer Schatten = Mitte dieser acht Tage – welcher Tag heraussticht, sieht man sofort." },
    { id: "D", grp: "Zahlen", name: "Kalender-Matrix", kurz: "Zwei Zeilen Tag und Nacht in Eis-Tönen, dazu die Nassemenge – ohne Diagramm." },
    { id: "E", grp: "Kurz gesagt", name: "Satz zuerst", kurz: "Erst die Aussage in Sprache, der Balken nur noch als Beleg darunter." },
    { id: "F", grp: "Bewegung und Sicherheit", name: "Auf und ab", kurz: "Über jedem Tag die Änderung zum Vortag – wo der Kurs steigt und wo er fällt." },
    { id: "G", grp: "Zahlen", name: "Kompaktliste", kurz: "Eine Zeile pro Tag mit Hoch, Tief und Nässe – die schnellste Lesart, auch auf dem Handy." },
    { id: "H", grp: "Kurz gesagt", name: "Frost und Nässe", kurz: "Zwei Zeilen: friert es nachts, und wie viel kommt runter? Die Temperatur ist nur Beiwerk." },
    { id: "I", grp: "Zahlen", name: "Zwei Hälften", kurz: "Tag 5–8 gegen Tag 9–12 – die Antwort auf „wird es später anders oder bleibt es so?" },
    { id: "J", grp: "Bewegung und Sicherheit", name: "Offene Tage", kurz: "Nur der Abstand der Modelle, Tag für Tag – welcher Kurs noch nicht gesetzt ist." }
  ];
  const IDS = ANSICHTEN.map(a => a.id);
  const STANDARD = "D";
  // Reihenfolge der Abschnitte im Popup. Sie steht hier, weil sie nicht aus der
  // Reihenfolge der ids folgt.
  const GRUPPEN = ["Kurs", "Zahlen", "Kurz gesagt", "Bewegung und Sicherheit"];

  function isAnsicht(v) { return IDS.indexOf(v) >= 0; }
  function num(v) { return (v == null || isNaN(v)) ? 0 : +v; }
  function isNum(v) { return Number.isFinite(v); }
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const wd = t => WTD[new Date(t + "T12:00:00").getDay()];
  const dtag = t => String(t).slice(8, 10) + "." + String(t).slice(5, 7);
  // Ein fehlender Wert bleibt ein Strich — eine 0 an dieser Stelle wäre eine
  // Zahl, die niemand vorhergesagt hat.
  const grad = v => (isNum(v) ? Math.round(v) + "°" : "—");
  const offen = t => num(t.spread) >= OFFEN_SPREAD;
  const modellNamen = modelle => (modelle && modelle.length ? modelle : [])
    .map(m => MODELL_NAME[m] || String(m));

  // ---------- Achse ----------
  // Aus den gezeigten Tagen gebildet, nicht starr -15..40: bei rund 54 px Höhe
  // bringt eine Jahres-Achse etwa 1 px pro Grad, damit klebten alle Balken auf
  // einer Höhe und die Spanne — die eigentliche Aussage — war nicht zu sehen.
  function scale(tage) {
    let lo = Infinity, hi = -Infinity;
    (tage || []).forEach(t => { if (isNum(t.lo)) lo = Math.min(lo, t.lo); if (isNum(t.hi)) hi = Math.max(hi, t.hi); });
    if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 10; }
    const pad = Math.max(1, Math.round((hi - lo) * 0.14));
    lo = Math.floor(lo - pad); hi = Math.ceil(hi + pad);
    if (hi - lo < 4) hi = lo + 4;
    const span = hi - lo;
    return { lo, hi, span, p: v => (hi - v) / span * 100 };   // Prozent von oben
  }

  // ---------- geteilte Bausteine ----------
  const W = 800;

  // Gebrochener Zug: null (ein Modell liefert an dem Tag nichts) reißt die Linie
  // ab, statt eine Linie durch eine erfundene Lücke zu ziehen.
  function zug(werte, H, cx) {
    let pts = [], out = "";
    (werte || []).forEach((v, i) => {
      if (!isNum(v)) { if (pts.length > 1) out += (out ? " L" : "M") + pts.join(" L"); pts = []; return; }
      pts.push(cx(i).toFixed(1) + "," + (H * v / 100).toFixed(1));
    });
    if (pts.length > 1) out += (out ? " L" : "M") + pts.join(" L");
    return out;
  }
  // Fläche zwischen zwei Reihen — nur über den Tagen, die beide Werte haben.
  function flaeche(oben, unten, H, cx) {
    const o = [], u = [];
    (oben || []).forEach((v, i) => {
      if (!isNum(v) || !isNum(unten[i])) return;
      o.push(cx(i).toFixed(1) + "," + (H * v / 100).toFixed(1));
      u.push(cx(i).toFixed(1) + "," + (H * unten[i] / 100).toFixed(1));
    });
    if (o.length < 2) return "";
    return `M${o.join(" L")} L${u.reverse().join(" L")} Z`;
  }
  // 0-°C-Linie, aber nur wenn sie in der Achse liegt.
  function nullLinie(H, sc) {
    const y = sc.p(0);
    if (y < 0 || y > 100) return "";
    return `<line x1="0" y1="${y.toFixed(1)}%" x2="${W}" y2="${y.toFixed(1)}%" stroke="var(--self-line-strong)" stroke-dasharray="3 4"/>`;
  }
  // Nassestreifen unten im Diagramm (Höhe nach mm, ab 1 mm gilt der Tag als nass).
  function nass(tage, H, cx, breite) {
    return (tage || []).map((t, i) => {
      if (!(num(t.pr) > 0)) return "";
      const h = Math.max(2, Math.min(H * 0.22, t.pr * 2.2));
      return `<rect x="${(cx(i) - breite / 2).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${breite.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="var(--self-blue)" opacity="${t.pr >= 3 ? ".7" : ".5"}"/>`;
    }).join("");
  }
  // Tagesachse. Jeder Tag trägt data-tday — daran zählt der Test, dass jede
  // Ansicht wirklich Tag 5–12 zeigt, unabhängig vom Layout.
  function achse(tage, mode) {
    return `<div class="tr-lbl">${(tage || []).map((t, i) => {
      const show = mode === "all" || i === 0 || i === tage.length - 1;
      return `<div data-tday="${escapeHtml(t.date)}">${wd(t.date)}${show ? `<small>${dtag(t.date)}</small>` : ""}</div>`;
    }).join("")}</div>`;
  }
  function zahlen(tage, key, cls) {
    return `<div class="tr-nums ${cls || ""}">${(tage || []).map(t => `<span>${grad(t[key])}</span>`).join("")}</div>`;
  }
  function titel(von, bis, note) {
    return `<div class="sec-h"><span>So geht es weiter · Tag ${von}–${bis}</span>`
      + `<span class="tr-note">${escapeHtml(note || "Mittelkurs, keine Warnung")}</span></div>`;
  }
  // Fußzeile: was der Balken ist, welche Tage offen sind, und warum die Ampel
  // hier aufhört. Der letzte Satz ist der Grund, weshalb es diese Zeile überhaupt
  // nur ohne Ampel gibt — er steht in jeder Ansicht.
  function fuss(tage, modelle, extra) {
    const u = (tage || []).filter(offen);
    const kern = u.length
      ? `Modelle sind uneins über: ${u.slice(0, 3).map(x => wd(x.date) + " " + dtag(x.date)).join(", ")} — da ist der Kurs offen.`
      : "Beide Modelle sind sich einig — das gilt aber nur für den Mittelkurs.";
    const na = modellNamen(modelle);
    return `<p class="tr-fuss">${extra ? escapeHtml(extra) + " " : ""}`
      + `Spanne zwischen ${na.map(escapeHtml).join(" und ")} (${na.length} Modelle), 🌧 ab 1 mm Tagesnass. `
      + escapeHtml(kern)
      + ` Einzelheiten wie Böen, Hagel oder Starkregen sind ab Tag 4 nicht mehr vorhersagbar — dafür bleibt die Ampel oben bei 72 Stunden.</p>`;
  }
  // Zahlenreihe über dem Diagramm: zwei verschiedene Modellwerte werden zur
  // Spanne; auf dem Handy bleibt der höhere (CSS), die Differenz steht im Titel.
  function spannText(t) {
    const w = (t.hoch || []).filter(isNum);
    if (w.length > 1 && Math.max(...w) - Math.min(...w) > 0) {
      return `<span class="tr-wide">${grad(Math.min(...w))}–${grad(Math.max(...w))}</span>`
        + `<span class="tr-narrow">${grad(Math.max(...w))}</span>`;
    }
    return grad(isNum(t.hi) ? t.hi : (w.length ? Math.max(...w) : null));
  }

  // ---------- A · Kursband ----------
  function A(ctx) {
    const H = 100, st = W / ctx.tage.length, cx = i => i * st + st / 2, sc = scale(ctx.tage);
    // Fehlende Werte bleiben null: zug() und flaeche() reissen dort ab. Wird ein
    // fehlender Wert zu 0 Grad, zeichnet die Seite einen Wert, den niemand
    // vorhergesagt hat.
    const hiP = ctx.tage.map(t => isNum(t.hi) ? sc.p(t.hi) : null);
    const loP = ctx.tage.map(t => isNum(t.lo) ? sc.p(t.lo) : null);
    const kaesten = ctx.tage.map((t, i) => !offen(t) ? "" :
      `<rect data-offen="1" x="${(i * st + 2).toFixed(1)}" y="2" width="${(st - 4).toFixed(1)}" height="${H - 2}" fill="none" stroke="var(--self-ice-deep)" stroke-dasharray="4 4" stroke-width="1.2"/>`).join("");
    const fl = flaeche(hiP, loP, H, cx);
    return `<div class="tr-nums hi">${ctx.tage.map(t => `<span>${grad(t.hi)}</span>`).join("")}</div>
      <div class="tr-band tr-h1"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${nullLinie(H, sc)}
        ${fl ? `<path d="${fl}" fill="var(--self-ice-deep)" opacity=".3"/>` : ""}
        ${(() => { const d = zug(hiP, H, cx); return d ? `<path d="${d}" fill="none" stroke="var(--self-ice-bright)" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ""; })()}
        ${(() => { const d = zug(loP, H, cx); return d ? `<path d="${d}" fill="none" stroke="var(--self-ice-deep)" stroke-width="1.4" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ""; })()}
        ${kaesten}${nass(ctx.tage, H, cx, st * 0.64)}</svg></div>
      ${zahlen(ctx.tage, "lo")}
      ${achse(ctx.tage, "all")}
      ${fuss(ctx.tage, ctx.modelle, "Fläche = Spanne der Modelle, durchgezogene Linie = Tageshoch, gestrichelt = Tiefstemperatur, blauer Streifen = Tagesnass; gestrichelte Kästen markieren die offenen Tage.")}`;
  }

  // ---------- B · Beide Modelle sichtbar ----------
  function B(ctx) {
    const H = 96, st = W / ctx.tage.length, cx = i => i * st + st / 2, sc = scale(ctx.tage);
    const n = Math.max(0, ...ctx.tage.map(t => (t.hoch || []).length));
    const reihe = k => ctx.tage.map(t => (t.hoch && isNum(t.hoch[k])) ? sc.p(t.hoch[k]) : null);
    const r0 = reihe(0), r1 = n > 1 ? reihe(1) : [];
    // Lücke zwischen den beiden Linien: sie IST die Aussage, deshalb liegt sie
    // als Fläche da, statt in einer Mittelzahl zu verschwinden.
    const luecke = n > 1 ? flaeche(r0, r1, H, cx) : "";
    const punkte = ctx.tage.map((t, i) => !offen(t) ? "" :
      `<circle data-offen="1" cx="${cx(i).toFixed(1)}" cy="${(sc.p(t.hi) / 100 * H).toFixed(1)}" r="4" fill="none" stroke="var(--self-ice-bright)" stroke-width="1.6"/>`).join("");
    const na = modellNamen(ctx.modelle);
    const z0 = zug(r0, H, cx), z1 = zug(r1, H, cx);
    return `<div class="tr-nums">${ctx.tage.map(t => `<span>${spannText(t)}</span>`).join("")}</div>
      <div class="tr-band tr-h2"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${nullLinie(H, sc)}${luecke}
        ${z0 ? `<path d="${z0}" fill="none" stroke="var(--self-ice-bright)" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ""}
        ${z1 ? `<path d="${z1}" fill="none" stroke="var(--self-ice-deep)" stroke-width="1.8" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>` : ""}
        ${punkte}</svg></div>
      <div class="tr-legend"><span><i class="l1"></i>${escapeHtml(na[0] || "Modell 1")}</span>
        ${n > 1 ? `<span><i class="l2"></i>${escapeHtml(na[1] || "Modell 2")}</span>` : ""}
        <span><u></u>offener Tag</span></div>
      ${achse(ctx.tage, "all")}
      ${fuss(ctx.tage, ctx.modelle, "Kein geglätteter Mittelwert, sondern jedes Modell als eigene Linie: berühren sie sich, sind sie einig; wächst der Abstand, ist der Kurs offen.")}`;
  }

  // ---------- C · Gegen die Mitte der acht Tage ----------
  // Der graue Schatten ist der MEDIAN der hier gezeigten acht Tage — rein aus
  // denselben trendDays-Werten gerechnet, ohne zweiten Abruf und ohne
  // Klimadatensatz. C ordnet die Tage also innerhalb dieses Zeitraums ein
  // („mild für diese Periode"), nicht gegen ein Klima. Eine Klima-Marke könnte
  // nur eine zweite Datenquelle liefern, und die soll diese Seite bewusst nicht
  // anfassen — deshalb steht das auch so im Text.
  // Median statt Mittel: ein einzelner Ausreißer-Tag verschiebt den Mittelwert,
  // die Mitte bleibt dort, was an den meisten Tagen ansteht.
  function mitte(werte) {
    const a = (werte || []).filter(isNum).sort((x, y) => x - y);
    if (!a.length) return null;
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  // Die Mitte der acht Tage als Referenzband: { hi, lo } der Mediane.
  function wochenMitte(tage) {
    const hi = mitte((tage || []).map(t => t.hi)), lo = mitte((tage || []).map(t => t.lo));
    return (hi == null || lo == null) ? null : { hi, lo };
  }
  // +3 / −2 / „mittig": eine Abweichung ohne Vorzeichen ist keine Richtung.
  function vorzeichen(d) {
    const r = Math.round(d);
    if (r === 0) return "mittig";
    return (r > 0 ? "+" : "−") + Math.abs(r) + "°";
  }
  function C(ctx) {
    const H = 104, st = W / ctx.tage.length, cx = i => i * st + st / 2;
    const m = wochenMitte(ctx.tage);
    const sc = scale(ctx.tage);
    const Y = v => (sc.p(v) / 100 * H).toFixed(1);
    // Schatten = Median-Hoch bis Median-Tief, mit zwei Markierungen.
    const band = m ? `<rect x="0" y="${Y(m.hi)}" width="${W}" height="${Math.max(1, (Y(m.lo) - Y(m.hi))).toFixed(1)}" fill="var(--self-ice)" opacity=".15"/>` : "";
    const marke = m ? [m.hi, m.lo].map(v =>
      `<line x1="0" y1="${Y(v)}" x2="${W}" y2="${Y(v)}" stroke="var(--self-ice)" stroke-width="1.4" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>`).join("") : "";
    const balken = ctx.tage.map((t, i) => {
      if (!isNum(t.hi) || !isNum(t.lo)) return "";   // kein Wert = kein Balken
      const h = Math.max(3, (Y(t.lo) - Y(t.hi)));
      const ab = m ? ` · Median ${grad(m.hi)}` : "";
      const inside = `<title>${wd(t.date)} ${dtag(t.date)}: ${grad(t.lo)}…${grad(t.hi)}${ab}</title>`;
      return offen(t)
        ? `<rect data-offen="1" x="${(i * st + st * 0.16).toFixed(1)}" y="${Y(t.hi)}" width="${(st * 0.68).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="none" stroke="var(--self-ice-deep)" stroke-dasharray="4 3" stroke-width="1.4">${inside}</rect>`
        : `<rect x="${(i * st + st * 0.16).toFixed(1)}" y="${Y(t.hi)}" width="${(st * 0.68).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="var(--self-ice-deep)" opacity=".72">${inside}</rect>`;
    }).join("");
    // Unter jedem Tag die Abweichung von der Mitte — das ist die eigentliche
    // Antwort dieser Ansicht, und sie lässt sich ohne zusätzliche Daten sagen.
    const lbl = ctx.tage.map(t => `<div data-tday="${escapeHtml(t.date)}">${wd(t.date)}<small>${dtag(t.date)}</small>`
      + (m && isNum(t.hi) ? `<em>${vorzeichen(t.hi - m.hi)}</em>` : "") + `</div>`).join("");
    return `<div class="tr-band tr-h3"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${band}${marke}${balken}${nass(ctx.tage, H, cx, st * 0.64)}</svg></div>
      ${zahlen(ctx.tage, "hi", "hi")}
      <div class="tr-lbl">${lbl}</div>
      <p class="tr-sub">${m ? `Schatten und gestrichelte Linien = Mitte dieser acht Tage (${grad(m.lo)}…${grad(m.hi)}). Der Kurs wird also innerhalb dieses Zeitraums eingeordnet — nicht gegen ein Klima.`
        : "Zu wenige Tage für eine Mitte — deshalb hier ohne Schatten."}</p>
      ${fuss(ctx.tage, ctx.modelle, "Balken = Spanne der Modelle über den ganzen Tag.")}`;
  }

  // ---------- D · Kalender-Matrix ----------
  // Farbton = reine Temperaturskala zwischen den beiden Eis-Marken. Die Skala ist
  // absichtlich an die eisige Markenfarbe gebunden: ein Ton wie die Stufenskala
  // würde nach Warnung aussehen, und das ist hier die falsche Aussage.
  const KALT = [111, 149, 173];    // --self-ice-deep
  const WARM = [188, 217, 233];    // --self-ice-bright
  function ton(v, sc) {
    const f = Math.max(0, Math.min(1, (num(v) - sc.lo) / Math.max(1e-6, sc.hi - sc.lo)));
    const m = KALT.map((k, i) => Math.round(k + (WARM[i] - k) * f));
    return `rgb(${m[0]},${m[1]},${m[2]})`;
  }
  function zeile(tage, key, sc, label) {
    return `<div class="tr-zeile"><span class="tr-rowl">${label}</span><div class="tr-grid">${tage.map(t =>
      `<div class="tr-mx" style="background:${ton(t[key], sc)}"><b>${grad(t[key])}</b></div>`).join("")}</div></div>`;
  }
  function D(ctx) {
    const sc = scale(ctx.tage);
    return `<div class="tr-zeile"><span class="tr-rowl">&nbsp;</span><div class="tr-grid">${ctx.tage.map(t =>
      `<div class="tr-mx-wd" data-tday="${escapeHtml(t.date)}"${offen(t) ? ' data-offen="1"' : ""}><span>${wd(t.date)}</span><small>${dtag(t.date)}</small></div>`).join("")}</div></div>
      ${zeile(ctx.tage, "hi", sc, "Tag")}
      ${zeile(ctx.tage, "lo", sc, "Nacht")}
      <div class="tr-zeile"><span class="tr-rowl">Nass</span><div class="tr-grid">${ctx.tage.map(t =>
        `<div class="tr-mx-n">${num(t.pr) > 0 ? `<i style="height:${Math.max(2, Math.min(16, num(t.pr) * 3))}px" title="${t.pr} mm"></i>` : ""}</div>`).join("")}</div></div>
      <div class="tr-legend">
        <span><b style="background:${ton(sc.lo, sc)}"></b>kühl</span>
        <span><b style="background:${ton((sc.lo + sc.hi) / 2, sc)}"></b>Mitte</span>
        <span><b style="background:${ton(sc.hi, sc)}"></b>mild</span>
        <span><b class="nass"></b>Tagesnass</span>
        <span class="tr-offen">gestrichelt = Modelle uneins</span></div>
      ${fuss(ctx.tage, ctx.modelle, "Kein Diagramm, nur Werte: Spalte = ein Tag, obere Zeile Tageshoch, untere Tiefstwert, darunter die Nassemenge.")}`;
  }

  // ---------- E · Satz zuerst ----------
  function E(ctx) {
    const T = ctx.tage.slice(), sc = scale(T);
    const warm = T.reduce((a, t) => (isNum(t.hi) && num(t.hi) > num(a.hi) ? t : a), T[0]);
    const kalt = T.reduce((a, t) => (isNum(t.lo) && num(t.lo) < num(a.lo) ? t : a), T[0]);
    const uneins = T.filter(offen);
    // Bereich über alle acht Tage. Ein „erst ruhig, dann der Ausschlag"-Satz wäre
    // eine Erfindung: der wärmste Tag liegt oft in der Mitte des Fensters, dann
    // wäre „später" falsch. Was sicher gesagt werden kann, ist der Bereich und wo
    // die Modelle auseinandergehen.
    const bereich = key => {
      const w = T.map(t => t[key]).filter(isNum);
      if (!w.length) return "—";
      const a = Math.min(...w), b = Math.max(...w);
      return a === b ? grad(a) : grad(a) + " bis " + grad(b);
    };
    const offenText = uneins.length
      ? `Am weitesten auseinander liegen die Modelle ${wd(uneins[0].date)} ${dtag(uneins[0].date)} über ${Math.round(uneins[0].spread)}°.`
      : "Die Modelle bleiben über alle acht Tage beieinander.";
    const sag = `Über ${T.length} Tage: tags <b>${bereich("hi")}</b>, nachts <b>${bereich("lo")}</b>. `
      + `Am wärmsten <b>${wd(warm.date)} ${dtag(warm.date)}</b> mit bis <b>${grad(warm.hi)}</b>, `
      + `am kältesten in der Nacht auf <b>${wd(kalt.date)}</b> mit <b>${grad(kalt.lo)}</b>. ${offenText}`;
    // Balkenhöhe in px statt Prozent: der Behälter hat keine feste Höhe, eine
    // Prozenthöhe wäre dort null und die Balken wären unsichtbar.
    const MIK_H = 44, MIK_MIN = 7;
    const mik = T.map(t => {
      if (!isNum(t.hi)) {
        return `<div data-tday="${escapeHtml(t.date)}" title="${wd(t.date)} ${dtag(t.date)}: Tageshoch fehlt">
          <i class="fehlt"></i><em>${wd(t.date)}</em><s></s></div>`;
      }
      const ante = Math.max(0, Math.min(1, (num(t.hi) - sc.lo) / Math.max(1e-6, sc.hi - sc.lo)));
      const h = Math.round(MIK_MIN + ante * (MIK_H - MIK_MIN));
      return `<div data-tday="${escapeHtml(t.date)}" title="${wd(t.date)} ${dtag(t.date)}: ${grad(t.lo)}…${grad(t.hi)}${t.wet ? ` · bis ${t.pr} mm` : ""}">
        <i ${offen(t) ? 'data-offen="1" ' : ""}class="${offen(t) ? "offen" : ""}" style="height:${h}px"></i><em>${wd(t.date)}</em><s>${t.wet ? "🌧" : ""}</s></div>`;
    }).join("");
    return `<p class="tr-lead">${sag}</p>
      <div class="tr-facts">
        <div class="tr-fact"><u>Spanne Tag</u><b>${bereich("hi")}</b></div>
        <div class="tr-fact"><u>kälteste Nacht</u><b>${wd(kalt.date)} ${grad(kalt.lo)}</b></div>
        <div class="tr-fact"><u>offen ab</u><b>${uneins.length ? `${wd(uneins[0].date)} ${dtag(uneins[0].date)}` : "keiner"}</b></div>
      </div>
      <div class="tr-micro">${mik}</div>
      ${fuss(ctx.tage, ctx.modelle, "Balken = Höhe des Tageshochs über der Achse dieser acht Tage.")}`;
  }

  // ---------- F · Aenderung zum Vortag ----------
  // Nicht der Kurs selbst, sondern die Bewegung: wo dreht er, und wie hart.
  // Der erste Tag bleibt ohne Balken — Verglichen wird nur, was zwei benachbarte
  // Tage wirklich liefert. Tag 4 liegt ausserhalb dieses Fensters, eine
  // Referenz von dort waere eine erfundene Zahl.
  function deltas(tage) {
    return (tage || []).map((t, i) => {
      if (!i || !isNum(t.hi) || !isNum(tage[i - 1].hi)) return null;
      return t.hi - tage[i - 1].hi;
    });
  }
  function F(ctx) {
    const T = ctx.tage, H = 100, st = W / T.length, cx = i => i * st + st / 2;
    const D = deltas(T);
    const maxAbs = Math.max(2, ...D.filter(isNum).map(Math.abs));
    const halb = H / 2;
    const balken = D.map((d, i) => {
      if (!isNum(d)) return "";
      const h = Math.max(2, Math.abs(d) / maxAbs * (halb - 6));
      const x = (cx(i) - st * 0.28).toFixed(1);
      // Fallend = nur Kontur, steigend = gefuellt. Keine zweite Farbfamilie:
      // ein warmer Ton waer hier eine Warnung, die niemand ausgesprochen hat.
      return d >= 0
        ? `<rect x="${x}" y="${(halb - h).toFixed(1)}" width="${(st * 0.56).toFixed(1)}" height="${h.toFixed(1)}" fill="var(--self-ice-deep)" opacity=".75"><title>${wd(T[i].date)}: ${vorzeichen(d)} gegen ${wd(T[i - 1].date)}</title></rect>`
        : `<rect x="${x}" y="${(halb + 1).toFixed(1)}" width="${(st * 0.56).toFixed(1)}" height="${h.toFixed(1)}" fill="none" stroke="var(--self-ice-deep)" stroke-width="1.4"><title>${wd(T[i].date)}: ${vorzeichen(d)} gegen ${wd(T[i - 1].date)}</title></rect>`;
    }).join("");
    const off = T.map((t, i) => !offen(t) ? "" :
      `<circle data-offen="1" cx="${cx(i).toFixed(1)}" cy="4" r="3" fill="none" stroke="var(--self-ice-bright)" stroke-width="1.4"/>`).join("");
    const reg = D.map((d, i) => `<span${isNum(d) ? ` title="${wd(T[i].date)} gegen ${wd(T[i - 1].date)}"` : ""}>${isNum(d) ? vorzeichen(d) : "—"}</span>`).join("");
    return `<div class="tr-band tr-h4"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="${halb}" x2="${W}" y2="${halb}" stroke="var(--self-line-strong)" stroke-dasharray="3 4"/>
        ${balken}${off}</svg></div>
      <div class="tr-nums delta">${reg}</div>
      ${achse(T, "all")}
      <div class="tr-legend"><span><i class="full"></i>hoch gegen den Vortag</span><span><i class="hohl"></i>runter gegen den Vortag</span></div>
      ${fuss(T, ctx.modelle, `Balken = Änderung des Tageshochs zum Vortag, größte Bewegung hier ${Math.round(maxAbs)}°. Der erste Tag hat keinen Vergleich in diesem Fenster.`)}`;
  }

  // ---------- G · Kompaktliste ----------
  // Die Lesart ohne Diagramm: eine Zeile pro Tag, von oben nach unten durch-
  // gegangen. Fuer das Handy gebaut, wo ein Diagramm nur 300 px breit wird.
  function G(ctx) {
    const T = ctx.tage;
    return `<ul class="tr-liste">${T.map(t => `<li class="tr-tg" data-tday="${escapeHtml(t.date)}"${offen(t) ? ' data-offen="1"' : ""}>
        <span class="tr-tg-d">${wd(t.date)} <small>${dtag(t.date)}</small></span>
        <span class="tr-tg-hi">${grad(t.hi)}</span>
        <span class="tr-tg-lo">${grad(t.lo)}</span>
        <span class="tr-tg-n">${num(t.pr) > 0 ? `${t.pr} mm` : "&nbsp;"}</span>
        <span class="tr-tg-o">${offen(t) ? `<em title="Modelle uneins ueber ${Math.round(t.spread)}°">±${Math.round(t.spread)}°</em>` : ""}</span>
      </li>`).join("")}</ul>
      ${fuss(T, ctx.modelle, "Eine Zeile pro Tag: Tageshoch, Tiefstwert, Nassemenge. Der Wert rechts nennt den Abstand der Modelle, wenn er groß ist.")}`;
  }

  // ---------- H · Frost und Naeche ----------
  // Zwei Fragen, die im Alltag mehr zaehlen als der Mittelwert: wird es nachts
  // frostig, und wie viel kommt runter? Dafuer rueckt die Temperatur zurueck.
  // "Unter null Grad" ist hier eine gerechnete Tatsache aus dem Tiefstwert,
  // keine Kategorie und keine Warnung.
  function H(ctx) {
    const T = ctx.tage;
    const mm = Math.max(1, ...T.map(t => num(t.pr)));
    const frost = T.map(t => {
      const kalt = isNum(t.lo) && t.lo < 0;
      return `<div class="tr-fz"${kalt ? ' data-kalt="1"' : ""}${offen(t) ? ' data-offen="1"' : ""} data-tday="${escapeHtml(t.date)}"
        title="${wd(t.date)} ${dtag(t.date)}: tiefste ${grad(t.lo)}${kalt ? " — unter null Grad" : ""}"><b>${grad(t.lo)}</b></div>`;
    }).join("");
    const wasser = T.map(t => {
      const h = num(t.pr) > 0 ? Math.max(3, Math.min(30, num(t.pr) / mm * 30)) : 0;
      // Kein data-offen hier: die Frostzeile direkt darueber traegt den Tag und
      // seine Markierung. Zweimal dieselbe Markierung waere eine doppelte Aussage.
      return `<div class="tr-wz">
        ${h ? `<i style="height:${h.toFixed(0)}px"></i><small>${t.pr}</small>` : `<u>·</u>`}</div>`;
    }).join("");
    const nachte = T.filter(t => isNum(t.lo) && t.lo < 0).length;
    return `<div class="tr-zeile"><span class="tr-rowl">unter 0°</span><div class="tr-grid">${frost}</div></div>
      <div class="tr-zeile"><span class="tr-rowl">Nässe mm</span><div class="tr-grid tr-grid-w">${wasser}</div></div>
      <div class="tr-legend"><span><b class="kalt"></b>Nacht unter null Grad</span><span><b class="nass"></b>Nässemenge, größter Wert ${mm.toFixed(mm < 10 ? 1 : 0)} mm</span><span class="tr-offen">gestrichelt = Modelle uneins</span></div>
      <p class="tr-sub">${nachte ? `${nachte} von ${T.length} Nächten gehen in diesem Fenster unter null Grad.` : `Keine der ${T.length} Nächte geht in diesem Fenster unter null Grad.`} Die Tageshöchstwerte stehen in einer anderen Ansicht — hier zählt, was über Nacht passiert.</p>
      ${fuss(T, ctx.modelle, "Gefüllte Kästen = Tiefstwert unter null Grad; Balken = Nässe des Tages in mm.")}`;
  }

  // ---------- I · Zwei Hälften ----------
  // Die Frage hinter der Zeile ist fast immer: wird es spaeter anders? "spaeter"
  // schreibt diese Ansicht deshalb nicht — sie vergleicht zwei feste Haelfften
  // und nennt die Zahl, die sie selbst gerechnet hat.
  function hoelfte(T, from, to) {
    const t = T.slice(from, to);
    const hi = mitte(t.map(x => x.hi)), lo = mitte(t.map(x => x.lo));
    const na = t.map(x => x.hi).filter(isNum);
    return { t, hi, lo,
      span: na.length ? Math.max(...na) - Math.min(...na) : 0,
      nass: t.reduce((a, x) => a + (isNum(x.pr) ? x.pr : 0), 0),
      offen: t.filter(offen).length };
  }
  function I(ctx) {
    const T = ctx.tage, h = Math.floor(T.length / 2);
    const A1 = hoelfte(T, 0, h), B1 = hoelfte(T, h, T.length);
    const tag = x => `${dtag(x[0].date)}–${dtag(x[x.length - 1].date)}`;
    const kaste = (n, d) => `<div class="tr-half">
        <u>${n}</u>
        <div class="tr-half-days">${d.t.map(x => `<span data-tday="${escapeHtml(x.date)}"${offen(x) ? ' data-offen="1"' : ""}>${wd(x.date)}</span>`).join("")}</div>
        <b>${isNum(d.hi) ? grad(d.hi) : "—"} <small>Median hoch</small></b>
        <b>${isNum(d.lo) ? grad(d.lo) : "—"} <small>Median tief</small></b>
        <span class="tr-half-f">Spanne ${Math.round(d.span)}° · Nässe ${d.nass.toFixed(d.nass < 10 ? 1 : 0)} mm · ${d.offen ? d.offen + " Tage offen" : "Modelle einig"}</span>
      </div>`;
    let sag;
    if (!isNum(A1.hi) || !isNum(B1.hi)) sag = "Zu wenige Werte für einen Vergleich der beiden Hälften.";
    else {
      const d = B1.hi - A1.hi, r = Math.round(d);
      sag = Math.abs(r) < 1
        ? `Beide Hälften liegen beieinander: ${grad(A1.hi)} gegen ${grad(B1.hi)} im Median.`
        : `Die zweite Hälfte liegt ${Math.abs(Math.round(r))}° ${r > 0 ? "über" : "unter"} der ersten (${grad(A1.hi)} gegen ${grad(B1.hi)} im Median).`;
      const dn = B1.nass - A1.nass;
      if (Math.abs(dn) >= 2) sag += ` Nässe: ${dn > 0 ? "mehr" : "weniger"} in der zweiten Hälfte (${A1.nass.toFixed(0)} gegen ${B1.nass.toFixed(0)} mm).`;
    }
    return `<div class="tr-halften">${kaste(`Tag ${ctx.von + 1}–${ctx.von + h} · ${tag(T.slice(0, h))}`, A1)}${kaste(`Tag ${ctx.von + h + 1}–${ctx.bis + 1} · ${tag(T.slice(h))}`, B1)}</div>
      <p class="tr-sub">${sag}</p>
      ${fuss(T, ctx.modelle, `Die Haelften sind die ersten und die letzten ${h} Tage dieses Fensters; verglichen wird der Median, nicht ein einzelner Tag.`)}`;
  }

  // ---------- J · Wie offen ist der Kurs ----------
  // Alles ausser der Unsicherheit ist weggelassen: ein Balken pro Tag, so hoch
  // wie der Abstand der Modelle. Wo nichts steht, sind sie einig.
  function J(ctx) {
    const T = ctx.tage, H = 88, st = W / T.length, cx = i => i * st + st / 2;
    const maxS = Math.max(1, ...T.map(t => num(t.spread)));
    const offensten = T.reduce((a, t) => (num(t.spread) > num(a.spread) ? t : a), T[0]);
    const stäbe = T.map((t, i) => {
      const h = Math.max(2, num(t.spread) / maxS * (H - 12));
      return `<div class="tr-sp" data-tday="${escapeHtml(t.date)}"${offen(t) ? ' data-offen="1"' : ""} title="${wd(t.date)} ${dtag(t.date)}: Abstand ${Math.round(num(t.spread))}°${offen(t) ? " — Kurs offen" : " — Modelle einig"}">
        <div class="tr-sp-bar"><i style="height:${h.toFixed(0)}px"${t.date === offensten.date ? ' class="max"' : ""}></i></div>
        <b>${Math.round(num(t.spread))}°</b><em>${wd(t.date)}</em></div>`;
    }).join("");
    return `<div class="tr-spalte">${stäbe}</div>
      <div class="tr-legend"><span><b class="spmax"></b>größter Abstand in diesem Fenster</span><span class="tr-offen">ab ${Math.round(OFFEN_SPREAD)}° gilt der Kurs als offen</span></div>
      <p class="tr-sub">${T.filter(offen).length
        ? `Am weitesten ${wd(offensten.date)} ${dtag(offensten.date)}: ${Math.round(num(offensten.spread))}° zwischen den Modellen. Der Kurs ist dort keine Zahl, sondern eine Spanne.`
        : `Kein Tag weicht mehr als ${Math.round(OFFEN_SPREAD)}° ab — die Modelle ziehen in diesem Fenster an einem Strang.`}</p>
      ${fuss(T, ctx.modelle, "Balken = Abstand der beiden Modelle an dem Tag. Die Temperatur selbst steht hier nicht — nur, wie sicher sie ist.")}`;
  }

  const BAU = { A, B, C, D, E, F, G, H, I, J };

  // Kopfnotiz je Ansicht: C verspricht keinen Vergleich mit einem Klima, sondern
  // die Mitte der gezeigten Tage — und die ist immer da, weil sie aus denselben
  // Zahlen kommt.
  function notiz(ansicht) {
    if (ansicht === "C") return "Mitte der acht Tage";
    return "Mittelkurs, keine Warnung";
  }

  // Eine Ansicht als HTML. Zu wenige Tage -> leer: aus zwei Tagen lässt sich
  // keine Tendenz behaupten, und eine halbe Zeile wäre schlimmer als keine.
  function render(ansicht, ctx) {
    const c = ctx || {};
    const tage = Array.isArray(c.tage) ? c.tage : [];
    if (tage.length < 3) return "";
    const id = isAnsicht(ansicht) ? ansicht : STANDARD;
    const kopf = titel(num(c.von) + 1, num(c.bis) + 1, notiz(id));
    return `<div class="sec tr-sec" data-trv="${id}">${kopf}<div class="tr-body">${BAU[id](c)}</div></div>`;
  }
  // Nur der Körper — für das Umschalten, ohne die Karte neu zu bauen.
  function body(ansicht, ctx) {
    const c = ctx || {};
    const tage = Array.isArray(c.tage) ? c.tage : [];
    if (tage.length < 3) return "";
    const id = isAnsicht(ansicht) ? ansicht : STANDARD;
    return BAU[id](c);
  }

  // Das Popup des Umschalters. role=menuitemradio, weil es genau eine Antwort ist.
  function menu(active) {
    // Zehn Eintraege sind eine Liste, kein Menü, wenn sie ohne Abschnitt
    // untereinander stehen. Geordnet wird NACH Gruppen — sonst erschiene
    // "Zahlen" dreimal, weil die ids in ihrer Entwicklungsreihenfolge
    // zwischen den Gruppen liegen (D, dann G, dann I).
    const out = [`<div class="trv-h">Ansicht „So geht es weiter“</div>`];
    GRUPPEN.forEach(g => {
      const kinder = ANSICHTEN.filter(a => a.grp === g);
      if (!kinder.length) return;
      out.push(`<div class="trv-g">${escapeHtml(g)}</div>`);
      kinder.forEach(a => out.push(`<button type="button" role="menuitemradio" class="trv-pick" data-trv="${a.id}"
          aria-checked="${String(a.id === active)}"><span class="trv-k">${a.id}</span>
          <span class="trv-t"><b>${a.name}</b><span>${a.kurz}</span></span></button>`));
    });
    return out.join("") + `<div class="trv-f">Gilt für alle Orte und wird im Browser gemerkt.</div>`;
  }

  return { ANSICHTEN, IDS, STANDARD, GRUPPEN, isAnsicht, render, body, menu, scale, ton, notiz,
    mitte, wochenMitte, vorzeichen, deltas, MODELL_NAME, OFFEN_SPREAD };
});

// SelfStorm Trend-Ansichten — „So geht es weiter" (Tag 5–12).
//
// Reine Funktion: herein kommen die Tage aus forecast.js (trendDays), heraus
// kommt ein HTML-String. Kein DOM, kein fetch, keine Live-API — deshalb in Node
// getestet (tests/trend.cjs) und in app.js nur noch aneinandergereiht.
//
// Zwei Lesarten, nicht mehr. Zehn Durchgaenge waren eine Liste, keine Auswahl:
//   K Tageskarten   — STANDARD. Pro Tag eine Karte: Symbol, Spanne, Wort,
//                     Regen-Prozent. Liest man von links nach rechts wie einen
//                     Ausblick, ohne erst eine Achse deuten zu müssen.
//   D Kalendermatrix— dieselben Werte in drei Zeilen (Tag / Nacht / Nässe). Wer
//                     Zahlen vergleichen will, vergleicht sie hier spaltengenau.
//
// Was beide Ansichten verbindet: sie zeigen dieselben Zahlen und halten
// dieselben drei Grenzen ein, die diese Sektion von der Ampel unterscheiden:
//   • nur Eis-Töne (self-ice*), NIE eine Farbe der Stufenskala (--self-lv-*)
//   • kein Wort der Stufenskala als Statuswort, keine Stufe, kein Score
//   • keine Schrift unter 11 px (die Größen stehen in index.html, dort .7rem)
//
// Browser: window.SelfStormTrend  ·  Node: require("./trend.js")
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SelfStormTrend = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Der Kern liefert Symbol und Wort zum Wettercode (dieselbe Deutung wie die
  // „Jetzt"-Zeile oben in der Karte). Ohne forecast.js — etwa im Node-Test —
  // bleibt ein Strich stehen, statt ein Zeichen zu raten.
  const FS = (typeof module === "object" && module.exports)
    ? require("./forecast.js")
    : (typeof globalThis !== "undefined" ? globalThis.SelfStormForecast : null);

  const WTD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  // Anzeigename je Modell-Schlüssel. Unbekannte Schlüssel bleiben lesbar, damit
  // eine neue Modellliste nie als Leerraum endet.
  const MODELL_NAME = { ecmwf_ifs025: "ECMWF", gfs_seamless: "GFS", icon_seamless: "ICON", gem_seamless: "GEM" };
  // Modelle uneins? Ab 4 Grad Spreizung beim Tageshoch gilt der Kurs als offen.
  // Sichtbar als gestrichelte Kontur — eine andere Farbe würde nach Stufe aussehen.
  const OFFEN_SPREAD = 4;
  // Ab so viel Prozent Regentag zeigt die Karte die Zahl. Darunter ist sie kein
  // Unterschied im Handeln, sondern Rauschen — und der Platz in der Karte knapp.
  const PROZEPT_AB = 20;

  const ANSICHTEN = [
    { id: "K", grp: "Karten", name: "Tageskarten", kurz: "Symbol, Spanne und Wort für jeden Tag – wie ein Ausblick zu lesen." },
    { id: "D", grp: "Zahlen", name: "Kalender-Matrix", kurz: "Zwei Zeilen Tag und Nacht in Eis-Tönen, dazu die Nassemenge – ohne Diagramm." }
  ];
  const IDS = ANSICHTEN.map(a => a.id);
  const STANDARD = "K";
  // Reihenfolge der Abschnitte im Popup. Sie steht hier, weil sie nicht aus der
  // Reihenfolge der ids folgt.
  const GRUPPEN = ["Karten", "Zahlen"];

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
  // Ein Vergleich braucht zwei echte Tageshochs. Fehlt eines, ist spread
  // zwar 0 — das ist keine Einigkeit, sondern ein unvollständiger Datensatz.
  function modellUnvollstaendig(t, modelle) {
    const w = (t.hoch || []).filter(isNum);
    const liste = Array.isArray(modelle) && modelle.length ? modelle : null;
    const erwartet = liste ? liste.length : Math.max(2, (t.hoch || []).length);
    return (!!liste && liste.length < 2) || w.length < erwartet || (t.hoch || []).length < erwartet;
  }

  // ---------- Achse und Rampe (nur Ansicht D) ----------
  // Aus den gezeigten Tagen gebildet, nicht starr -15..40: eine Jahres-Achse
  // brächte bei vier Grad Spanne kaum einen Unterschied zwischen den Zellen
  // hervor — und die Spanne ist die eigentliche Aussage.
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
  // Eiskühle Rampe von --self-ice-deep nach --self-ice-bright. Bewusst keine
  // Stufenfarbe: kühl bis mild ist hier eine Beschreibung, keine Warnung.
  const KALT = [111, 149, 173];    // --self-ice-deep
  const WARM = [188, 217, 233];    // --self-ice-bright
  function ton(v, sc) {
    const f = Math.max(0, Math.min(1, (num(v) - sc.lo) / Math.max(1e-6, sc.hi - sc.lo)));
    const m = KALT.map((k, i) => Math.round(k + (WARM[i] - k) * f));
    return `rgb(${m[0]},${m[1]},${m[2]})`;
  }

  // ---------- gemeinsame Bausteine ----------
  function titel(von, bis, note) {
    return `<div class="sec-h"><span>So geht es weiter · Tag ${von}–${bis}</span>`
      + `<span class="tr-note">${escapeHtml(note || "keine Warnung")}</span></div>`;
  }
  // Fußzeile: was zu sehen ist, welche Tage offen sind, und warum die Ampel hier
  // aufhört. Der letzte Satz ist der Grund, weshalb es diese Zeile überhaupt
  // nur ohne Ampel gibt — er steht in jeder Ansicht.
  // `was` beschreibt die Werte DIESER Ansicht. Es ist ein Parameter, weil die
  // beiden verschiedene zeigen: K die beiden Tageshochs und Regen-Prozent, D die
  // Nassemenge in mm. Ein gemeinsamer Satz würde der einen Ansicht etwas
  // versprechen, das sie nicht zeigt.
  function fuss(tage, modelle, extra, was) {
    const unvoll = (tage || []).filter(t => modellUnvollstaendig(t, modelle));
    const u = (tage || []).filter(t => offen(t) && !modellUnvollstaendig(t, modelle));
    const na = modellNamen(modelle);
    const liste = xs => xs.slice(0, 3).map(x => wd(x.date) + " " + dtag(x.date)).join(", ")
      + (xs.length > 3 ? ` und ${xs.length - 3} weitere` : "");
    let kern;
    if (unvoll.length) {
      kern = `Unvollständig: ${liste(unvoll)} — Modellwerte fehlen, daher ist kein Vergleich möglich.`;
      if (u.length) kern += ` Uneins über: ${liste(u)} — da ist der Kurs offen.`;
    } else if (u.length) {
      kern = `Modelle sind uneins über: ${liste(u)} — da ist der Kurs offen.`;
    } else if (na.length && na.length < 2) {
      kern = "Nur ein Modell liefert Werte — ein Vergleich ist nicht möglich.";
    } else {
      kern = "Beide Modelle sind sich einig — das gilt aber nur für den Mittelkurs.";
    }
    return `<p class="tr-fuss">${extra ? escapeHtml(extra) + " " : ""}`
      + escapeHtml(was || `Spanne zwischen ${na.map(escapeHtml).join(" und ")} (${na.length} Modelle).`)
      + " " + escapeHtml(kern)
      + ` Einzelheiten wie Böen, Hagel oder Starkregen sind ab Tag 4 nicht mehr vorhersagbar — dafür bleibt die Ampel oben bei 72 Stunden.</p>`;
  }
  // Die unterste Zeile jeder Tageskarte: wie weit die Modellhochs auseinander
  // liegen. „Hoch“ statt „Temperatur“ oder „Modelle“, damit der Text in eine
  // Karte von ~82 px ohne Umbruch passt — und weil das Wort in der Zeile darüber
  // schon vom Wetter streitet. Ohne diesen Unterschied laesen zwei Karten-Zeilen
  // einander widersprechend („Wetter uneins“ und „Modelle einig“).
  // Eine Prozentzahl („90 % Konsens“) waere hier eine Erfindung: bei zwei
  // Modellen kann ein Vergleich nie feiner als „einig / uneins“ sein.
  function fussText(t, modelle) {
    const w = (t.hoch || []).filter(isNum);
    if (modellUnvollstaendig(t, modelle)) return "unvollständig";
    if (!offen(t)) return "einig";
    if (w.length > 1 && Math.max.apply(null, w) - Math.min.apply(null, w) > 0)
      return `${Math.round(Math.min.apply(null, w))}–${Math.round(Math.max.apply(null, w))}°`;
    return "offen";
  }

  // Was das graue Feld beim Drüberfahren sagt, weil die Karte dafür zu schmal
  // ist: dass hier die Modelle über dem Tageshoch verglichen werden, nicht die
  // Temperatur des Tages.
  function titelFuss(t, na) {
    const w = (t.hoch || []).filter(isNum);
    const wer = (na || []).join(" und ") || "die Modelle";
    if (modellUnvollstaendig(t, na)) {
      return `Modelle über dem Tageshoch unvollständig (${wer}) — `
        + (w.length ? "ein Modellwert fehlt" : "Modellwerte fehlen") + ", kein Vergleich möglich";
    }
    if (!offen(t)) return `Modelle über dem Tageshoch einig (${wer})`;
    if (w.length > 1 && Math.max.apply(null, w) - Math.min.apply(null, w) > 0)
      return `Modelle über dem Tageshoch uneins: ${grad(Math.min.apply(null, w))} bis ${grad(Math.max.apply(null, w))} (${wer})`;
    return "Modelle über dem Tageshoch uneins — ein Modell hat für den Tag keinen Wert";
  }

  // Symbol und Wort zu einem Tag. GEMESSEN (Hamburg, 12-Tage-Fenster): die zwei
  // Modelle melden fast nie denselben Wettercode — 7 von 8 Tagen waren uneins.
  // Ein Strich oder ein "uneins" auf jeder zweiten Karte waehr ein Ausblick, der
  // nur noch von seinem eigenen Streit redet. Die Karte zeigt deshalb das Wetter
  // EINES Modells und sagt offen welches; der Streit ueber die Naesche bleibt an
  // der Prozentzahl ("bis …%") und der Kurs-Streit an der Kontur stehen.
  // Kein Mittelkurs und kein erratener dritter Wettertyp.
  // Die Farb-Symbole hängen im Browser an window.SelfStormWx, in Node am
  // require. Fehlt wxicons.js (Skript nicht geladen), bleibt das Emoji aus
  // forecast.js als Rueckfalle — ein Bild fehlt lieber als ein Strich.
  const WX = (typeof module === "object" && module.exports)
    ? require("./wxicons.js")
    : (typeof globalThis !== "undefined" ? globalThis.SelfStormWx : null);

  const nassIcon = () => (WX && WX.ui)
    ? `<span class="ui-i ui-i-nass" aria-hidden="true">${WX.ui("rain")}</span>` : "";

  // Das Nass-Zeichen (Regentropfen) ist dasselbe wie in wxicons.js, nur ohne
  // Wolke: es steht fuer Niederschlag bzw. Regenwahrscheinlichkeit, nicht fuer
  // einen ganzen Wettertyp. Bewusst kein 💧 — das malt das Betriebssystem und
  // ist auf manchen Geraten einfarbig weiss. Fehlt wxicons.js, bleibt die Stelle
  // leer und die Zahl steht allein; erfunden wird nichts.

  function wetter(t) {
    if (!FS || !FS.wmoText || !Array.isArray(t.codes) || !t.codes.length)
      return { sym: "", wort: "", leer: true, beide: [] };
    // Erstes Modell mit einem Code — faellt ECMWF aus, redet GFS.
    const code = t.codes.find(c => isNum(c));
    const w = FS.wmoText(code, true);
    // sym ist jetzt ein SVG-String, kein Emoji: auf jedem Gerat dasselbe Bild
    // in denselben Farben (siehe wxicons.js).
    return { sym: (WX && WX.icon) ? WX.icon(code, true) : w[0], wort: w[1], leer: false,
      beide: t.codes.map(c => FS.wmoText(c, true)[1]) };
  }

  // ---------- K · Tageskarten (Standard) ----------
  // Eine Karte pro Tag, gelesen von links nach rechts wie ein Ausblick:
  // Wochentag und Datum in EINER Zeile, Symbol, dann die zwei Zahlen
  // (Tageshoch / Tief) mit dem Balken, dann das Wetterwort, dann Regen-Prozent,
  // dann der Modell-Abstand als graues Feld.
  //
  // Der Balken ist der Spielraum DES Tages (Tief bis Hoch) auf einer Achse, die
  // sich alle acht Tage teilen — deshalb vergleichen sich die Karten
  // untereinander, ohne dass eine dritte Zahl in die Zeile muesste. Der Ton
  // zeigt die Lage des Tageshochs in derselben Achse (kuehl = tiefes Eis,
  // mild = helles Eis). Bewusst keine Stufenfarbe: der Ton beschreibt eine
  // Temperatur, keinen Gefahrenzustand.
  //
  // Was im Mockup "90 % Konsens" hiess, steht hier als echter Vergleich: zwei
  // Modelle koennen nie feiner als "einig" oder "Spanne a–b°" urteilen — eine
  // Prozentzahl waere eine Zahl, die kein Modell berechnet hat.
  const BAR_H = 15;   // px hohe Balkens; Fuellung in px gerechnet, damit im
                      // HTML keine Prozentzahlen stehen (ein Test verbietet
                      // erfundene Prozente in dieser Ansicht strikt)
  function K(ctx) {
    const na = modellNamen(ctx.modelle);
    // Die Balken aller Tage teilen sich EINE Achse (tiefster Nacht- bis hoechster
    // Tageswert dieser acht Tage) — erst das macht sie vergleichbar. Bewusst
    // ohne die Modell-Streuung, sonst aendert ein einzelner Ausreisser alle
    // acht Balken. Eine Luecke in einem Modell (null) verschiebt nichts.
    const kant = [];
    (ctx.tage || []).forEach(t => {
      if (isNum(t.lo)) kant.push(t.lo);
      (t.hoch || []).forEach(h => { if (isNum(h)) kant.push(h); });
    });
    if (kant.length < 2) kant.push(0, 10);
    // OHNE Polster: der kaelteste Tag beruehrt den Fuss, der waermste die Decke.
    // Die Rampe der Kalender-Matrix polstert (dort geht es um Ton-Unterschiede);
    // ein 15 px-hoher Balken verschenkt mit 14 % Polster sofort ein Drittel —
    // gemessen fuellte ein Tag dann nur 4 von 15 px und war als Aussage verloren.
    let lo = Math.min.apply(null, kant), hi = Math.max.apply(null, kant);
    if (hi - lo < 4) hi = lo + 4;
    const sc = { lo, hi, span: hi - lo, p: v => (hi - v) / (hi - lo) * 100 };
    const karten = ctx.tage.map(t => {
      const off = offen(t);
      const unvoll = modellUnvollstaendig(t, na);
      const w = wetter(t);
      // Tageshoch und Tief — zwei Zahlen: eine fuer warm, eine fuer kalt.
      const hohe = (t.hoch || []).filter(isNum);
      const hHi = hohe.length ? Math.max.apply(null, hohe) : null;
      const hLo = hohe.length ? Math.min.apply(null, hohe) : null;
      const weit = hohe.length > 1 && hHi - hLo > 0;
      const gradZeile = `<span class="tr-k-hi">${grad(weit ? hHi : (isNum(t.hi) ? t.hi : hHi))}</span>`
        + `<span class="tr-k-tief">/ ${grad(t.lo)}</span>`;
      // Der Balken: von Tief bis Hoch, auf der gemeinsamen Achse aller Tage.
      // Ein Tag ohne eigene Zahlen (Modellluecke) bleibt ohne Balken statt
      // einem halben.
      const kante = isNum(t.hi) ? t.hi : hHi;
      let bar = "";
      if (isNum(t.lo) && isNum(kante)) {
        const y = v => (sc.hi - Math.max(sc.lo, Math.min(sc.hi, v))) / Math.max(1e-6, sc.hi - sc.lo) * BAR_H;
        const top = Math.round(y(Math.min(kante, sc.hi)));
        const bot = Math.round(y(Math.max(t.lo, sc.lo)));
        bar = `<span class="tr-k-ba" data-achse="${escapeHtml(grad(sc.lo) + "\u2026" + grad(sc.hi))}" title="${escapeHtml(`Spielraum ${grad(t.lo)} bis ${grad(kante)} · Achse ${grad(sc.lo)} bis ${grad(sc.hi)}`)}" aria-hidden="true">`
          // Der Farbverlauf gehoert zur SKALA, nicht zum Stueck: er liegt ueber
          // die volle Trackhoehe und wird um den Abstand des Tages nach oben
          // geschoben. Ein Tag oben im Track ist deshalb warm, einer unten kalt
          // – dieselbe Skala, acht mal ausgeschnitten.
          + `<i style="top:${top}px;height:${Math.max(2, bot - top)}px;`
          + `background-position:0 ${-top}px"></i></span>`;
      }
      const proz = isNum(t.prob) && t.prob >= PROZEPT_AB
        // Nass-Zeichen: eigenes SVG (wxicons.js) statt 💧 — dasselbe Zeichen wie
        // in den Karten darueber, und in Regenblau statt in Betriebssystemfarben.
        // Fehlt wxicons (alter Cache, Test ohne Modul), steht nur die Zahl da.
        ? `<div class="tr-k-p">${nassIcon()}${t.probUneins ? "bis " : ""}${Math.round(t.prob)}%</div>` : "";
      const titelText = `${wd(t.date)} ${dtag(t.date)} · Tageshoch ${grad(hHi)}`
        + (weit ? ` (Modelle ${grad(hLo)}–${grad(hHi)})` : "") + ` · Nacht ${grad(t.lo)}`
        + (w.wort ? ` · ${w.wort}` : "")
        + (t.codeUneins && w.beide.length > 1 ? ` (Modelle: ${w.beide.join(" / ")})` : "")
        + (isNum(t.prob) ? ` · Regen bis ${Math.round(t.prob)} %` : "")
        + (unvoll ? " · Modellwerte unvollständig" : off ? " · Modelle uneins" : "");
      return `<div class="tr-k"${off ? ' data-offen="1"' : ""} data-tday="${escapeHtml(t.date)}" title="${escapeHtml(titelText)}">`
        + `<div class="tr-k-d"><b>${wd(t.date)}</b><small>${dtag(t.date)}</small></div>`
        + `<div class="tr-k-s" aria-hidden="true">${w.sym || "<i>—</i>"}</div>`
        + `<div class="tr-k-t">${gradZeile}${bar}</div>`
        + `<div class="tr-k-w">${escapeHtml(w.wort)}</div>`
        + (proz || `<div class="tr-k-p" aria-hidden="true">&nbsp;</div>`)
        + `<div class="tr-k-f" title="${escapeHtml(titelFuss(t, na))}">${escapeHtml(fussText(t, na))}</div>`
        + `</div>`;
    }).join("");
    // Fuss in zwei kurzen Zeilen: was die Karte zeigt, welche Tage offen sind,
    // und warum es hier keine Ampel gibt. Der letzte Satz ist der Grund,
    // weshalb diese Zeile ohne Ampel auskommt.
    const unvoll = (ctx.tage || []).filter(t => modellUnvollstaendig(t, na));
    const u = (ctx.tage || []).filter(t => offen(t) && !modellUnvollstaendig(t, na));
    const liste = xs => xs.slice(0, 3).map(x => wd(x.date) + " " + dtag(x.date)).join(", ")
      + (xs.length > 3 ? ` und ${xs.length - 3} weitere` : "");
    let kern;
    if (unvoll.length) {
      kern = `Unvollständig: ${liste(unvoll)} — Modellwerte fehlen, daher kein Vergleich.`;
      if (u.length) kern += ` Uneins über dem Tageshoch: ${liste(u)}.`;
    } else if (u.length) {
      kern = `Uneins über dem Tageshoch: ${liste(u)} — dort ist der Kurs offen.`;
    } else if (na.length && na.length < 2) {
      kern = "Nur ein Modell liefert Werte — ein Vergleich ist nicht möglich.";
    } else {
      kern = "Beide Modelle liegen beim Tageshoch beieinander — feiner urteilen zwei Modelle nicht.";
    }
    return `<div class="tr-karten">${karten}</div>`
      + `<p class="tr-sub">Balken = Spielraum von Tief bis Hoch, alle acht Tage auf derselben Achse`
        + ` · Symbol und Wort nach ${escapeHtml(na[0] || "dem ersten Modell")}`
        + ` · ${nassIcon()} ab ${PROZEPT_AB} % Regentag · gestrichelte Karte = Modelle uneins über dem Hoch</p>`
      + `<p class="tr-fuss">Zwei Zahlen = Tageshoch und Tief; das graue Feld = was die`
        + ` ${na.length} Modelle (${na.map(escapeHtml).join(" und ")}) über dem Tageshoch auseinanderliegen. ${escapeHtml(kern)}`
        + ` Böen, Hagel oder Starkregen sind ab Tag 4 nicht mehr vorhersagbar — dafür endet die Ampel bei 72 Stunden.</p>`;
  }

  // ---------- D · Kalender-Matrix ----------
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
        <span>${nassIcon()}ab 1 mm</span>
        <span class="tr-offen">gestrichelt = Modelle uneins</span></div>
      ${fuss(ctx.tage, ctx.modelle,
        "Kein Diagramm, nur Werte: Spalte = ein Tag, obere Zeile Tageshoch, untere Tiefstwert, darunter die Nassemenge.",
        // Das Regenzeichen steht in der Legende direkt ueber diesem Satz — im
        // Fuss waere es ein zweites Zeichen fuer dasselbe, und fuss() escaped
        // den Text, ein Bild koennte hier also nur als kaputter Markup-Rest stehen.
        "Die Zellenfarbe reicht von kühl bis mild innerhalb dieser acht Tage, Tagesnass ab 1 mm.")}`;
  }

  const BAU = { K: K, D: D };

  function notiz(id, c) {
    const na = modellNamen(c && c.modelle);
    return na.length ? `Modelle: ${na.join(" / ")} · keine Warnung` : "Mittelkurs, keine Warnung";
  }

  // Eine Ansicht als HTML. Zu wenige Tage -> leer: aus zwei Tagen lässt sich
  // keine Tendenz behaupten, und eine halbe Zeile wäre schlimmer als keine.
  function render(ansicht, ctx) {
    const c = ctx || {};
    const tage = Array.isArray(c.tage) ? c.tage : [];
    if (tage.length < 3) return "";
    const id = isAnsicht(ansicht) ? ansicht : STANDARD;
    const kopf = titel(num(c.von) + 1, num(c.bis) + 1, notiz(id, c));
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

  return { ANSICHTEN, IDS, STANDARD, GRUPPEN, isAnsicht, render, body, menu, scale, ton, notiz, BAR_H, titelFuss,
    fussText, MODELL_NAME, OFFEN_SPREAD, PROZEPT_AB };
});

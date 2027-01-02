// SelfStorm Wetter-Symbole — ein SVG pro WMO-Wettercode.
//
// Warum kein Emoji: ein Emoji zeichnet das Betriebssystem, nicht wir. Welches
// Symbol und WELCHE Farben jemand sieht, haengt vom Gerat ab — auf Svens
// Desktop erscheinen sie als weisse Umrisszeichnung, und damit sieht Niesel aus
// wie Schnee und Regen aus wie Schneeregen. Ein eigenes SVG ist auf jedem Gerat
// dasselbe Bild und kann die Farben tragen, die die Aussage tragen:
// blau = Wasser, weiss = Eis, gelb = Sonne.
//
// Zeichen-Regeln dieser Datei:
//   • 24x28-Raster. Die unteren 9 Einheiten sind fuer fallende Teile (Tropfen,
//     Flocken, Blitz) reserviert — deshalb ruehrt nichts an der Wolke, wenn ein
//     Regenschauer dazukommt.
//   • EINE Wolke, nur verschoben und skaliert (keine Sonderformen): acht Symbole
//     nebeneinander muessen wie eine Familie aussehen. Die Wolke ist aus
//     Kreisen und einem Sockel gebaut, nicht aus einem von Hand gesetzten Pfad —
//     bei einer Handzeichnng entstehen dae Nahte und kuerzen die Sonne zu.
//   • keine Farbe der Ampel-Skala (--self-lv-* / forecast.js LV_COL). Gelb ist
//     hier die Sonne, keine Warnung; tests/wxicons.cjs prueft dagegen nach.
//   • alles inline (kein fetch, keine Datei, kein <img>): die CSP der Seite
//     laedt keine fremden Bilder, und 300 Byte sind kein request wert.
//   • aria-hidden: das Symbol ist Schmuck zur Wortzeile daneben, der Text ist
//     die Aussage — ein Vorleser sagt also nicht "Wolke" zu jedem Tag.
//
// Browser: window.SelfStormWx  ·  Node: require("./wxicons.js")
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SelfStormWx = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Naturtoene, bewusst NICHT die Ampelfarben der App.
  const C = {
    sun: "#f0b429", sunDeep: "#d99414", sunGlow: "#ffd766",
    moon: "#dbe6f0",
    cloud: "#c3d3e0",           // tags: helles Eis
    cloudNight: "#93a7bb",
    cloudDark: "#8ea6ba",       // Nass-Wolke tritt zurueck, der fallende Teil gewinnt
    cloudDarkNight: "#7e93a8",
    rain: "#4a90d9",            // dasselbe Blau wie die Regenbalken in den Kurven
    ice: "#7fd6e8",             // Eisregen: kaelter, gruenlicher Blauton
    snow: "#eaf4fb",
    fog: "#9fb3c2"
  };

  // Die eine Wolke. cx = Mitte, base = Unterkannte, s = Groesse.
  function cloud(cx, base, s, fill) {
    const r = (v) => Math.round(v * 100) / 100;
    return `<g fill="${fill}">`
      + `<rect x="${r(cx - 7 * s)}" y="${r(base - 5 * s)}" width="${r(14 * s)}" height="${r(5 * s)}" rx="${r(2.5 * s)}"/>`
      + `<circle cx="${r(cx)}" cy="${r(base - 9 * s)}" r="${r(5 * s)}"/>`
      + `<circle cx="${r(cx - 5 * s)}" cy="${r(base - 5 * s)}" r="${r(3.6 * s)}"/>`
      + `<circle cx="${r(cx + 5 * s)}" cy="${r(base - 5 * s)}" r="${r(3.6 * s)}"/>`
      + `</g>`;
  }

  // Regentropfen: n Stuecke, gleichmaessig unter der Wolke, im Wechsel versetzt.
  function drops(n, col, y) {
    const xs = n <= 1 ? [12] : n === 2 ? [9.8, 14.2] : n === 3 ? [8.6, 12, 15.4] : [7.8, 10.6, 13.4, 16.2];
    let o = "";
    for (let i = 0; i < n; i++) {
      const yy = y + (i % 2 ? 1.5 : 0);
      o += `<path d="M${xs[i]} ${yy}c0 0-1.4 1.8-1.4 2.7a1.4 1.4 0 0 0 2.8 0c0-.9-1.4-2.7-1.4-2.7z" fill="${col}"/>`;
    }
    return o;
  }

  // Schneeflocken: drei Striche, kein Detail — bei 22 px zeigt ein Sechsstern
  // nur Matsch, zwei gekreuzte Linien lesen sich aber als Flocke.
  function flakes(n, col) {
    const xs = n < 3 ? [10, 14] : [8.2, 12, 15.8];
    return xs.slice(0, n).map(x =>
      `<path d="M${x} 19.6v4M${x - 1.7} 20.6l3.4 2M${x + 1.7} 20.6l-3.4 2" stroke="${col}" stroke-width="1.05" stroke-linecap="round"/>`
    ).join("");
  }

  function sun(cx, cy, r, glow) {
    let rays = "";
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const x1 = cx + Math.cos(a) * (r + 1.4), y1 = cy + Math.sin(a) * (r + 1.4);
      const x2 = cx + Math.cos(a) * (r + 3.2), y2 = cy + Math.sin(a) * (r + 3.2);
      rays += `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${C.sun}" stroke-width="1.6" stroke-linecap="round"/>`;
    }
    return rays + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.sun}"/>`
      + (glow ? `<circle cx="${cx}" cy="${cy}" r="${r - 1.2}" fill="${C.sunGlow}" opacity=".7"/>` : "")
      + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.sunDeep}" stroke-width=".6" opacity=".5"/>`;
  }

  // Mondsichel aus zwei Bogensegmenten — EIN Pfad, kein ausgeschnittener Kreis.
  // Ein zweiter Kreis in Hintergrundfarbe waere eine Luüge: die Symbole hängen
  // auf der Karte (#161b22), in der Jetzt-Zeile und auf dem Chip — der
  // Hintergrund ist nicht ueberall gleich, und ein falscher Kreis rande als
  // heller Klecks durch.
  function moon(cx, cy, r) {
    const e = r * 0.34;                       // wie weit die Sichel geoeffnet ist
    return `<path d="M${(cx + e).toFixed(2)} ${(cy - r).toFixed(2)}`
      + `a${r} ${r} 0 1 0 0 ${(2 * r).toFixed(2)}`
      + `a${(r * 1.34).toFixed(2)} ${(r * 1.34).toFixed(2)} 0 1 1 0 -${(2 * r).toFixed(2)}z"`
      + ` fill="${C.moon}" opacity=".96"/>`;
  }

  const fogLines = col => [19.4, 21.8, 24.2].map((y, i) =>
    `<path d="M${4.6 + i * 0.8} ${y}h${14.8 - i * 1.6}" stroke="${col}" stroke-width="1.6" stroke-linecap="round" opacity="${(0.95 - i * 0.2).toFixed(2)}"/>`).join("");

  const bolt = `<path d="M13.1 18.6l-3.4 4.4h2.4l-.9 2.7 4-4.7h-2.5l1.1-2.4z" fill="${C.sun}"/>`;

  // Gueltiger WMO-Code (4677): endliche Zahl 0..99. null, leere Strings und
  // Arrays sind KEIN Code 0 — Number(null), Number("") und Number([]) waeren 0
  // und haetten fehlende Daten als Sonne gezeichnet. Dieselbe Regel wie wmoText
  // in forecast.js; die Paritaet von Wort und Bild prueft tests/wxicons.cjs.
  function wxCode(code) {
    if (code == null || Array.isArray(code)) return null;
    if (typeof code === "string" && code.trim() === "") return null;
    const c = Number(code);
    return Number.isFinite(c) && c >= 0 && c <= 99 ? c : null;
  }

  // WMO 4677 -> Bild. Tag/Nacht tauscht nur Sonne gegen Mond und die Wolke
  // gegen einen naeheren Ton — die Form bleibt identisch, sonst veraendert sich
  // beim Aktualisieren halbzufaellig das Bild.
  function icon(code, day) {
    const c = wxCode(code);
    const hell = day ? C.cloud : C.cloudNight;
    const dunkel = day ? C.cloudDark : C.cloudDarkNight;
    const wrap = body => `<svg viewBox="0 0 24 28" aria-hidden="true" focusable="false">${body}</svg>`;
    const WET = c => c >= 51;                       // Nass: Wolke tritt zurueck
    const wolke = (s, base) => cloud(12, base == null ? 17.6 : base, s, WET(c) ? dunkel : hell);
    if (c == null) return wrap("");   // neutral: kein Symbol, keine Sonne erraten
    if (c >= 95) return wrap(wolke(1, 17.2) + bolt);
    if (c >= 85) return wrap(wolke(1, 17.4) + flakes(3, C.snow));
    if (c >= 80) return wrap(wolke(1, 17.2) + drops(3, C.rain, 19.4));
    if (c >= 71) return wrap(wolke(1, 17.4) + flakes(2, C.snow));
    if (c >= 66) return wrap(wolke(1, 17.4) + drops(2, C.ice, 19.6));
    if (c >= 61) return wrap(wolke(1, 17.2) + drops(3, C.rain, 19.4));
    if (c >= 51) return wrap(wolke(1, 17.6) + drops(2, C.rain, 20.2));
    if (c === 45 || c === 48) return wrap(cloud(12, 16.4, .92, hell) + fogLines(C.fog));
    if (c === 3) return wrap(wolke(1, 17.6));
    // Teils bewoelkt: Sonne/Mond klein hinten links, Wolke kleiner vorne rechts.
    if (c === 2) return wrap(
      (day ? sun(7.4, 7.6, 3.2, false) : moon(7.4, 7.6, 3.6))
      + cloud(14.4, 18.6, .78, hell));
    if (c === 1) return wrap(day ? sun(12, 13, 5, true) : moon(12, 13, 5.2));
    return wrap(day ? sun(12, 13, 5.4, true) : moon(12, 13, 5.6));
  }

  // ---------- Zeichen fuer Kategorien und Knopfe (kein Wetter-Code) ----------
  // Andere Aufgabe als die Wetter-Symbole: diese Zeichen stehen neben Worten in
  // der Oberflaeche ("Sturm", "amtlich", "mein Standort") und ersetzen ein
  // Emoji. Sie sind deshalb als Strichzeichnung in currentColor gebaut — sie
  // uebernehmen die Textfarbe, die ihre Zeile schon hat, statt wie ein Emoji
  // eine eigene mitzubringen. Ein Deichsel-Warnzeichen faerbt sich so von selbst
  // rot, wo die Zeile rot ist, und dezent grau, wo sie grau ist.
  //
  // 24x24 (nicht 24x28 wie die Wetter-Symbole): diese Zeichen stehen in einer
  // Textzeile, nicht ueber einer Zahl, und brauchen keinen fallenden Teil.
  const U = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" '
          + 'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">';
  const UI = {
    // Sturm: drei Stoesse, der vordere mit Haken — liest sich als Wind, nicht als Liste
    wind: () => U + '<path d="M2.5 8h11.5a2.6 2.6 0 1 0-2.6-2.6"/>'
      + '<path d="M2.5 12h15a2.6 2.6 0 1 1-2.6 2.6"/>'
      + '<path d="M2.5 16h7.5"/></svg>',
    // Nass: EIN Tropfen. Steht fuer Niederschlag und Regenwahrscheinlichkeit —
    // dieselbe Form wie die fallenden Tropfen der Wetter-Symbole.
    rain: () => U + '<path d="M12 3.6c0 0-6 6.7-6 10.4a6 6 0 0 0 12 0c0-3.7-6-10.4-6-10.4z"/></svg>',
    gewitter: () => U + '<path d="M13.4 2.6 6.2 12.9h4.4L9.4 21.4l7.6-10.6h-4.6z"/></svg>',
    // Hitze: Thermometer. Absichtlich kein orangeflaechiges Emoji — die Stufe
    // faerbt bereits die Lampe daneben, das Zeichen soll nicht doppelt warnen.
    hitze: () => U + '<path d="M13.8 14.2V5.2a2.3 2.3 0 0 0-4.6 0v9a4.4 4.4 0 1 0 4.6 0z"/>'
      + '<path d="M11.5 8.6v6.9"/></svg>',
    // Frost: Eiskristall mit sechs Speichen und je zwei Kurzarmen
    frost: () => U + '<path d="M12 2.8v18.4M4 7.4l16 9.2M20 7.4 4 16.6"/>'
      + '<path d="M9.6 4.9 12 2.8l2.4 2.1M9.6 19.1 12 21.2l2.4-2.1"/></svg>',
    // Schnee: drei Achsen ohne Kurzarme — bei 14 px unterscheidbar von Frost
    schnee: () => U + '<path d="M12 3.4v17.2M4.5 7.7l15 8.6M19.5 7.7l-15 8.6"/></svg>',
    // Nebel: vier Baender, nach unten kuerzer werdend (wie im Wetter-Symbol)
    nebel: () => U + '<path d="M4 8.5h16M6 12h12M5 15.5h13M7.5 19h8"/></svg>',
    // Warnung: Dreieck mit Ausrufezeichen. Kein Rot von hier aus — wo es steht,
    // faerbt die Zeile (und die Ampel-Farbe kommt aus forecast.js LV_COL).
    gefahr: () => U + '<path d="M12 3.6 21.4 20H2.6z"/><path d="M12 9.4v4.4"/><path d="M12 16.9h.01"/></svg>',
    // Standort: Pin mit Loch
    standort: () => U + '<path d="M12 21.4s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/>'
      + '<path d="M12 12.6a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z"/></svg>',
    // Datenschutz: Schloss
    schloss: () => U + '<path d="M6.4 10.6h11.2v9.4H6.4z"/><path d="M8.6 10.6V7.8a3.4 3.4 0 0 1 6.8 0v2.8"/>'
      + '<path d="M12 14.2v2.4"/></svg>',
    // Ansicht waehlen: Zahnrad. ⚙ als Schriftzeichen wird auf manchen Geraten
    // als farbiges Emoji gezeichnet — dasselbe Problem wie bei den Wetter-Emojis.
    zahnrad: () => U + '<circle cx="12" cy="12" r="3.2"/>'
      + '<path d="M12 2.6v2.6M12 18.8v2.6M4.7 4.7l1.9 1.9M17.4 17.4l1.9 1.9M2.6 12h2.6'
      + 'M18.8 12h2.6M4.7 19.3l1.9-1.9M17.4 6.6l1.9-1.9"/></svg>',
    // Kaffee: Tasse mit Henkel und zwei Dampfschwaden
    tasse: () => U + '<path d="M4.6 9.4h11.6v5.2a4.2 4.2 0 0 1-4.2 4.2H8.8a4.2 4.2 0 0 1-4.2-4.2z"/>'
      + '<path d="M16.2 10.6h2a2.4 2.4 0 0 1 0 4.8h-2"/>'
      + '<path d="M8.2 6.6c1.1-.9.2-2 1.1-2.9M12 6.6c1.1-.9.2-2 1.1-2.9"/></svg>',
    // Impressum/Recht: Waage
    recht: () => U + '<path d="M12 3.6v16.8M6.6 20.4h10.8M4 8.4h16"/>'
      + '<path d="M4 8.4 1.8 14h4.4zM20 8.4 17.8 14h4.4z"/></svg>'
  };
  // Name -> Zeichen. Der Name ist der Schluessel, damit ein fehlendes Zeichen
  // leer bleibt statt ein falsches zu zeigen (kein Raten in der Oberflaeche).
  function ui(name) { const f = UI[name]; return f ? f() : ""; }

  // Statische Stellen im HTML ([data-ico="…"]) fuellt dieses Modul selbst.
  // Warum hier und nicht in app.js: die Radarseite (karte.html) laedt KEIN
  // app.js, aber BEIDE Seiten laden diese Datei — ein Mechanismus fuer beide.
  // In Node (tests/) existiert kein document, das Modul bleibt dort rein.
  if (typeof document !== "undefined") {
    const fuelle = () => document.querySelectorAll("[data-ico]").forEach(e => {
      if (!e.firstChild) { const z = ui(e.dataset.ico); if (z) e.innerHTML = z; }
    });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fuelle);
    else fuelle();
  }

  return { icon, ui, C };
});

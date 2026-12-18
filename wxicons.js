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

  // WMO 4677 -> Bild. Tag/Nacht tauscht nur Sonne gegen Mond und die Wolke
  // gegen einen naeheren Ton — die Form bleibt identisch, sonst veraendert sich
  // beim Aktualieren halbzufaellig das Bild.
  function icon(code, day) {
    const c = Number(code);
    const hell = day ? C.cloud : C.cloudNight;
    const dunkel = day ? C.cloudDark : C.cloudDarkNight;
    const wrap = body => `<svg viewBox="0 0 24 28" aria-hidden="true" focusable="false">${body}</svg>`;
    const WET = c => c >= 51;                       // Nass: Wolke tritt zurueck
    const wolke = (s, base) => cloud(12, base == null ? 17.6 : base, s, WET(c) ? dunkel : hell);
    if (!Number.isFinite(c)) return wrap("");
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

  return { icon, C };
});

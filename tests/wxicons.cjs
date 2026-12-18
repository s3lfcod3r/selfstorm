// Tests fuer die eigenen Wetter-Symbole (wxicons.js).
//
// Warum ueberhaupt eigene Symbole: ein Emoji zeichnet das Betriebssystem. Auf
// manchen Geraten (Svens Desktop) erscheinen sie als weisse Umrisszeichnung —
// dann ist Niesel nicht von Schnee zu unterscheiden. Diese Datei prueft deshalb
// vor allem: jedes Symbol traegt UNSERE Farben und ist ein SVG.
const assert = require('node:assert/strict');
const W = require('../wxicons.js');
const F = require('../forecast.js');

// Die WMO-Codes, die Open-Meteo liefern kann (4677), plus Randwerte.
const CODES = [0, 1, 2, 3, 4, 7, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 68,
  71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];
const LEER = '<svg viewBox="0 0 24 28" aria-hidden="true" focusable="false"></svg>';

// ---------- 1) jedes Symbol ist ein SVG ----------
for (const c of CODES) for (const day of [true, false]) {
  const svg = W.icon(c, day);
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `code ${c} day=${day}: ist ein SVG`);
  assert.ok(svg.includes('aria-hidden="true"'), `code ${c} day=${day}: Schmuck, wird nicht vorgelesen`);
  assert.ok(/<svg[^>]*viewBox="0 0 24 28"/.test(svg), `code ${c} day=${day}: gemeinsames 24x28-Raster`);
  assert.ok(/(fill|stroke)=/.test(svg), `code ${c} day=${day}: hat ein gezeichnetes Teil`);
}

// ---------- 2) Farbe aus unsern Dateien, keine weisse Umrisszeichnung -------
const AMPEL = ['#3fb56b', '#f4c534', '#f5892f', '#e5484d'];   // tokens.css / LV_COL
const farbenVon = svg => [...new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{6})"/gi)].map(m => m[1].toLowerCase()))];
for (const c of CODES) for (const day of [true, false]) {
  const svg = W.icon(c, day);
  assert.ok(farbenVon(svg).length >= 1, `code ${c} day=${day}: traegt Farbe`);
  for (const f of farbenVon(svg))
    assert.ok(!AMPEL.includes(f), `code ${c} day=${day}: ${f} ist eine Ampelfarbe — ein Symbol warnt nicht`);
  // Ein Kreis in Hintergrundfarbe wuerde auf anderer Unterlage als Klecks
  // durchscheinen: die Symbole haengen auf der Karte, in der Jetzt-Zeile und
  // im Popup-Chip, und die Flaechen sind unterschiedlich.
  assert.ok(!/#0b0f16|#161b22|#1c2333/i.test(svg), `code ${c} day=${day}: malt keine Hintergrundfarbe`);
}

// ---------- 3) Nass ist an der Farbe zu unterscheiden ----------
assert.ok(farbenVon(W.icon(61, true)).includes(W.C.rain), 'Regen: Regenblau');
assert.ok(farbenVon(W.icon(80, true)).includes(W.C.rain), 'Regenschauer: dasselbe Blau wie Regen');
assert.ok(farbenVon(W.icon(66, true)).includes(W.C.ice), 'Eisregen: eigener kaelterer Ton');
assert.notEqual(W.C.ice, W.C.rain, 'Eisregen und Regen sind NICHT dieselbe Farbe');
assert.ok(farbenVon(W.icon(71, true)).includes(W.C.snow), 'Schnee: Eisweiss');
assert.ok(farbenVon(W.icon(95, true)).includes(W.C.sun), 'Gewitter: Blitz gelb');
assert.ok(farbenVon(W.icon(45, true)).includes(W.C.fog), 'Nebel: eigener Grauton');
assert.ok(farbenVon(W.icon(1, true)).includes(W.C.sun), 'klar am Tag: Sonne gelb');
assert.ok(farbenVon(W.icon(1, false)).includes(W.C.moon), 'klar nachts: Mond');
assert.ok(!farbenVon(W.icon(1, false)).includes(W.C.sun), 'nachts keine Sonne');
// Niesel und Schnee duerfen nicht dasselbe Bild sein (der Emoji-Fall)
assert.notEqual(W.icon(51, true), W.icon(71, true), 'Niesel ist ein anderes Bild als Schnee');
assert.notEqual(W.icon(61, true), W.icon(71, true), 'Regen ist ein anderes Bild als Schnee');

// ---------- 4) die Symbole sind eine Familie ----------
const nWolken = svg => (svg.match(/<g fill=/g) || []).length;
for (const c of [3, 45, 51, 61, 66, 71, 80, 85, 95])
  assert.equal(nWolken(W.icon(c, true)), 1, `code ${c}: genau EINE Wolke`);
// Der fallende Teil aendert die Wolke nicht: Regen, Schnee und Gewitter haben
// dieselbe Wolkengeometrie, nur der Ton tritt fuer den fallenden Teil zurueck.
const geo = svg => (svg.match(/<circle[^>]*r="([0-9.]+)"/g) || []).map(m => m.match(/r="([0-9.]+)"/)[1]).join(',');
assert.equal(geo(W.icon(61, true)), geo(W.icon(71, true)), 'Regen und Schnee: identische Wolkenform');
assert.equal(geo(W.icon(61, true)), geo(W.icon(95, true)), 'Regen und Gewitter: identische Wolkenform');
assert.equal(geo(W.icon(61, true)), geo(W.icon(61, false)), 'Regen: Tag und Nacht gleiche Form');

// ---------- 5) nichts laeuft aus dem Raster ----------
// Ein Symbol, das ueber den Rand malt, wird abgeschnitten — bei einem 22 px
// grossen Icon faellt das erst auf dem Handy auf. Geprueft wird die echte
// Geometrie: absolut gesetzte Attribute und jeder Punkt der Pfade.
//
// Der Pfad-Parser ist absichtlich klein, aber ehrlich: Grossbuchstaben setzen
// absolut, Kleinbuchstaben relativ, ein Bogen (a/A) haelt vier Zahlenpaare und
// drei Flaggen bereit. Ein regex, der einfach alle Zahlen liest, ist an dieser
// Stelle wertlos — er liest die Flaggen "0 1 0" und Hexfarben wie #f0b429 mit.
function pfadPunkte(d) {
  const pts = [];
  let x = 0, y = 0, befehl = '';
  const teile = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) || [];
  let i = 0;
  const zahl = () => parseFloat(teile[i++]);
  while (i < teile.length) {
    if (/[a-zA-Z]/.test(teile[i])) { befehl = teile[i++]; continue; }
    const rel = befehl === befehl.toLowerCase();
    const px = v => (rel ? x : 0) + v, py = v => (rel ? y : 0) + v;
    switch (befehl.toUpperCase()) {
      case 'M': case 'L': {
        x = px(zahl()); y = py(zahl()); pts.push([x, y]); break;
      }
      case 'H': { x = px(zahl()); pts.push([x, y]); break; }
      case 'V': { y = py(zahl()); pts.push([x, y]); break; }
      case 'C': case 'S': { for (let k = 0; k < 4; k++) pts.push([px(zahl()), py(zahl())]); x = pts[pts.length - 1][0]; y = pts[pts.length - 1][1]; break; }
      case 'Q': case 'T': { for (let k = 0; k < 2; k++) pts.push([px(zahl()), py(zahl())]); x = pts[pts.length - 1][0]; y = pts[pts.length - 1][1]; break; }
      case 'A': { const rx = zahl(), ry = zahl(); zahl(); zahl(); zahl();
        x = px(zahl()); y = py(zahl()); pts.push([x, y]);
        // Der Bogen kann bis zu rx/ry ueber seinen Endpunkt hinausreichen.
        pts.push([x - rx, y - ry], [x + rx, y + ry]); break;
      }
      case 'Z': { break; }
      default: { i++; break; }
    }
  }
  return pts;
}
function umrand(svg) {
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  const bei = (a, b) => {
    if (!(Number.isFinite(a) && Number.isFinite(b))) return;
    lo[0] = Math.min(lo[0], a); lo[1] = Math.min(lo[1], b);
    hi[0] = Math.max(hi[0], a); hi[1] = Math.max(hi[1], b);
  };
  for (const el of svg.matchAll(/<([a-z]+)([^>]*)\/?>/g)) {
    const at = n => { const m = el[2].match(new RegExp('\\b' + n + '="(-?[\\d.]+)"')); return m ? parseFloat(m[1]) : null; };
    const d = el[2].match(/\bd="([^"]+)"/);
    if (d) for (const [a, b] of pfadPunkte(d[1])) bei(a, b);
    const cx = at('cx'), cy = at('cy'), r = at('r');
    if (cx != null && cy != null) { bei(cx - (r || 0), cy - (r || 0)); bei(cx + (r || 0), cy + (r || 0)); }
    const x = at('x'), y = at('y');
    if (x != null && y != null) { bei(x, y); bei(x + (at('width') || 0), y + (at('height') || 0)); }
  }
  return { lo, hi };
}
for (const c of CODES) for (const day of [true, false]) {
  const svg = W.icon(c, day);
  if (svg.replace(/^<svg[^>]*>/, '') === '</svg>') continue;   // leer ist erlaubt
  const u = umrand(svg);
  // 3 Einheiten Luft aussen: die Striche haben Linienstaerke und werden
  // skaliert mitgezeichnet, 1 waere zu streng, 5 ein eindeutig falsches Bild.
  assert.ok(u.lo[0] >= -3 && u.lo[1] >= -3 && u.hi[0] <= 27 && u.hi[1] <= 31,
    `code ${c} day=${day}: Umrandung ${u.lo.map(v => v.toFixed(1))}..${u.hi.map(v => v.toFixed(1))} ausserhalb 24x28`);
}
// Gegenprobe: der Test muss ein kaputtes Symbol wirklich erwischen
const kaputt = umrand('<circle cx="90" cy="9" r="4"/>');
assert.ok(kaputt.hi[0] > 27, 'Gegenprobe: ein Punkt bei cx=90 wird gefunden');

// ---------- 6) kaputte und fehlende Eingaben ----------
// Was KEIN Zahlenwert ist, bleibt ein leerer Platz — geraten wird nicht.
for (const bad of [undefined, NaN, 'quatsch', {}, function () {}])
  assert.equal(W.icon(bad, true), LEER, `${String(bad)}: kein Zahlenwert, kein Bild`);
// (Ein echtes JS-Symbol als Code wirft beim Umwandeln — in beiden Dateien.
//  Die API liefert Zahlen oder null, deshalb wird dafuer nicht abgefangen.)
// ACHTUNG, fundierte Grenze: null und der leere String werden ZU 0 — und 0 ist
// ein gueltiger Code (klar). Der Kern macht das genauso (wmoText), Wort und
// Bild laufen also nicht auseinander. Der Kommentar im Kern verspricht fuer
// einen fehlenden Code allerdings einen neutralen Strich; beides zusammen geht
// nicht auf. Das ist Sven gemeldet und hier als IST-Zustand festgehalten —
// geaendert wird daran erst nach seiner Entscheidung, weil es die Wetter-
// Aussage einer ganzen Karte betrifft.
assert.equal(W.icon(null, true), W.icon(0, true), 'null faellt auf Code 0 (klar) — wie im Kern');
assert.equal(W.icon('', true), W.icon(0, true), 'leerer String ebenso');
assert.equal(W.icon([], true), W.icon(0, true), 'leeres Array ebenso — Number([]) ist 0');
assert.equal(F.wmoText(null, true)[1], F.wmoText(0, true)[1], 'der Kern deutet null ebenfalls als klar');
assert.equal(W.icon(1, undefined), W.icon(1, false), 'ohne Tag/Nacht-Angabe: nacht (keine Sonne um Mitternacht)');

// ---------- 7) Paritaet mit der Wortliste des Kerns ----------
// forecast.js wmoText() nennt das Wetter in Worten, wxicons.js das Bild. Beide
// müssen dieselben Stufen kennen — sonst gibt es ein Wort ohne Bild.
for (const c of [0, 1, 2, 3, 45, 51, 61, 66, 71, 80, 85, 95]) {
  assert.ok(F.wmoText(c, true)[1].length > 0, `code ${c}: der Kern kennt ein Wort`);
  assert.ok(W.icon(c, true).length > LEER.length, `code ${c}: es gibt auch ein Bild`);
}
// Ueber die Regel, die der Kern setzt: ein Code, den die Wortliste nicht kennt,
// faellt auf klar/sonnig zurueck. Das Bild folgt bewusst DEMSELBEN Zweig —
// Wort und Bild duerfen nie auseinanderlaufen (ein Tag, der "sonnig" heisst,
// darf nicht als Wolke stehen). Was dabei offen bleibt und Sven gemeldet ist:
// WMO 4 und 7 (Dunst, Aschewolke) sind keine Sonne. Der Kern sagt sie seit
// 0.9.x so an; das Bild andert daran nichts, es waere eine Wetter-Entscheidung.
for (const c of [4, 7, 50]) {
  const wort = F.wmoText(c, true)[1];
  assert.ok(W.icon(c, true).includes(wort === 'sonnig' ? W.C.sun : W.C.cloud),
    `code ${c}: Bild und Wort (${wort}) zeigen dieselbe Deutung`);
}
// Nur was KEIN Code ist (kein Zahlenwert), bleibt ein leerer Platz — geraten
// wird in beiden Dateien nicht.
assert.equal(W.icon('quatsch', true), LEER, 'kein Zahlenwert: kein Bild');
assert.equal(F.wmoText('quatsch', true)[0], '\u2014', 'kein Zahlenwert: das Ersatz-Zeichen im Wort');

console.log('PASS wxicons');

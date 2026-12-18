#!/usr/bin/env node
// SelfStorm Rendering-Test — die Karte im echten Browser, ohne echtes Netz.
//
// Warum das existiert: der Rechen-Kern ist dicht getestet, aber app.js (Karten-
// Rendering) war es nie. Genau so ist 0.8.9 die halbe Regression durchgerutscht
// — normalizeFc rechnete richtig, die Karte blieb trotzdem auf "Daten nicht
// abrufbar" stehen. Ein Zahlentest konnte das nicht sehen, weil der Fehler erst
// im Zusammenspiel von Fetch, Normalisierung und DOM auftrat.
//
// Was hier geprueft wird (in Chromium, mit zwei Szenarien):
//   - Karte wird fertig (kein "Laedt …", kein "Daten nicht abrufbar")
//   - Gewitter-/Sturmlage ergibt wirklich Stufe 3+ und die amtliche Warnung
//   - Trend-Leiste Tag 5-12 erscheint — und bleibt frei von Ampelfarben
//   - kein horizontale Uberlauf bei 360/390/834/1440 px
//   - kein Text unter 11 px, keine Klickflaeche unter 24 px
//   - keine JavaScript-Fehler, keine fehlende eigene Datei
//
// Alles Netzwerk wird gemockt (Open-Meteo, Bright Sky, DWD-WFS). Der Test ist
// dadurch Deterministisch: aendert eine Live-API ihre Form, faellt hier nichts
// grundlos weg — dafuer pruefen die andern Tests die echten Formen.
//
// Aufruf:  node tests/render.cjs
// In GitHub Actions laeuft dieser Test immer (tests.yml). Laeuft er lokal ohne
// Playwright-Browser, sagt er das deutlich — und bricht NICHT ab. In der CI ist
// ein fehlender Browser ein Fehler, sonst waere die Pruefung still leer.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const IN_CI = process.env.GITHUB_ACTIONS === 'true';

function loadPlaywright() {
  try { return require('playwright'); } catch (e) { }
  try { return require('../shot/node_modules/playwright'); } catch (e) { return null; }
}
const PW = loadPlaywright();

function ausstieg(warum) {
  if (IN_CI) { console.error('FEHLER (CI): ' + warum + ' — der Rendering-Test wurde nicht ausgefuehrt.'); process.exit(1); }
  console.log('SKIP  ' + warum + '  (lokal — in der CI laeuft dieser Test verpflichtend)');
  process.exit(0);
}
if (!PW) ausstieg('playwright nicht gefunden (npm ci in shot/)');

// ---------- Fixturen: dieselbe Antwort-Form wie Open-Meteo ----------
// Stunden als Ortszeit-Ketten ("2026-12-18T07:00"), so wie die API mit
// timezone=Europe/Berlin antwortet — app.js parse sie als lokale Zeit.
function stunden(n) {
  const out = []; const d = new Date(); d.setMinutes(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const x = new Date(d.getTime() + i * 3600000);
    const p = v => String(v).padStart(2, '0');
    out.push(x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()) + 'T' + p(x.getHours()) + ':00');
  }
  return out;
}
function tage(n) {
  const out = []; const d = new Date();
  for (let i = 0; i < n; i++) {
    const x = new Date(d.getTime() + i * 86400000);
    const p = v => String(v).padStart(2, '0');
    out.push(x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()));
  }
  return out;
}
const konst = (n, v) => Array.from({ length: n }, () => v);

// ruhige Winterlage / Sturmlage mit Gewitter am Nachmittag
function fcMain(sturm) {
  const t = stunden(96), n = t.length;
  const code = konst(n, sturm ? 1 : 1), cape = konst(n, sturm ? 20 : 10),
    gust = konst(n, sturm ? 25 : 14), pr = konst(n, 0), temp = konst(n, 7),
    snow = konst(n, 0), vis = konst(n, 20000), pprob = konst(n, sturm ? 30 : 5);
  if (sturm) for (let i = 8; i < 12; i++) { code[i] = 95; cape[i] = 1600; gust[i] = 88; pr[i] = 6; pprob[i] = 80; }
  const day = tage(4);
  const hc = { time: t, weather_code: code, cape, wind_gusts_10m: gust, precipitation: pr,
    precipitation_probability: pprob, temperature_2m: temp, snowfall: snow, visibility: vis };
  // mit models=... liefert Open-Meteo zusaetzlich jede Spalte pro Modell
  for (const m of ['icon_seamless', 'gfs_seamless', 'ecmwf_ifs025', 'gem_seamless']) {
    hc['weather_code_' + m] = code.slice(); hc['cape_' + m] = cape.slice();
    hc['wind_gusts_10m_' + m] = gust.slice(); hc['temperature_2m_' + m] = temp.slice();
  }
  return {
    hourly: hc,
    minutely_15: { time: konst(8, t[0]).map((s, i) => s), precipitation: konst(8, sturm ? 0.4 : 0) },
    current: { time: t[0], temperature_2m: 6.5, apparent_temperature: 3.9, relative_humidity_2m: 78,
      wind_gusts_10m: sturm ? 62 : 18, weather_code: sturm ? 61 : 1, is_day: 0 },
    daily: { time: day, weather_code: konst(4, 61), precipitation_sum: konst(4, 1.2),
      precipitation_probability_max: konst(4, 60), wind_gusts_10m_max: konst(4, sturm ? 78 : 30),
      temperature_2m_max: konst(4, 8), temperature_2m_min: konst(4, 1),
      sunrise: day.map(d => d + 'T08:12'), sunset: day.map(d => d + 'T16:24') }
  };
}
// Tag 5-12, zwei Modelle: eine echte Spanne, damit die Balken verschieden sind
function fcTrend() {
  const t = tage(12);
  const a = [3, 4, 2, 5, 6, 7, 8, 5, 4, 6, 7, 3], b = [3, 4, 7, 5, 10, 7, 8, 12, 4, 6, 9, 3];
  const la = a.map(v => v - 4), lb = b.map(v => v - 6);
  // Wettercode und Regen-Prozent gehoeren zu Ansicht K (Tageskarten). Gemischt
  // gesetzt: einige Tage melden beide Modelle denselben Code (Symbol erscheint),
  // andere verschiedene (Karte bleibt ohne Symbol und sagt 'Wetter uneins').
  return { daily: { time: t,
    temperature_2m_max_ecmwf_ifs025: a, temperature_2m_min_ecmwf_ifs025: la,
    precipitation_sum_ecmwf_ifs025: [0, 0, 0, 0, 2, 0, 0, 9, 1, 0, 0, 0],
    weather_code_ecmwf_ifs025:      [3, 3, 1, 3, 61, 3, 3, 61, 3, 3, 1, 3],
    precipitation_probability_max_ecmwf_ifs025: [10, 8, 5, 12, 40, 15, 18, 70, 22, 9, 14, 31],
    temperature_2m_max_gfs_seamless: b, temperature_2m_min_gfs_seamless: lb,
    precipitation_sum_gfs_seamless: [0, 0, 1, 0, 0, 0, 3, 6, 0, 0, 0, 0],
    weather_code_gfs_seamless:      [3, 1, 1, 3, 80, 3, 3, 61, 3, 3, 45, 3],
    precipitation_probability_max_gfs_seamless: [12, 6, 5, 20, 55, 15, 18, 62, 22, 9, 11, 48] } };
}
const dwdSevere = JSON.stringify({ location: { name: 'Hamburg' }, alerts: [
  { event_de: 'ORKANARTIGE BOEEN', severity: 'severe', onset: stunden(2)[0], expires: stunden(14)[13],
    instruction_de: 'Feststehende Gegenstaende sichern. Meiden Sie Waelder und Baustellen.' }
] });
const dwdLeer = JSON.stringify({ location: { name: 'Hamburg' }, alerts: [] });

// ---------- Lokaler Server: die echten Repo-Dateien ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/json; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function serverStart() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
      const fp = path.join(ROOT, rel);
      // nur Dateien innerhalb des Projekts ausliefern
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404, { 'content-type': 'text/plain' }); res.end('nicht gefunden: ' + rel); return;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(fp)] || 'application/octet-stream' });
      fs.createReadStream(fp).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// ---------- Pruefungen ----------
const erg = [];
const meld = (ok, name, dazu) => erg.push({ ok, text: (ok ? 'PASS  ' : 'FAIL  ') + name + (dazu ? '  | ' + dazu : '') });
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);

// Messung im Seitengeruest: Uberlauf, Schriftgroessen, Klickflaechen
const MESS = () => {
  const q = s => [...document.querySelectorAll(s)];
  const sicht = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const vk = document.documentElement;
  let horiz = Math.round(vk.scrollWidth - vk.clientWidth);
  const card = document.querySelector('.card');
  const innen = card ? card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight || 0) : 0;
  const raus = [];
  if (card) [...card.querySelectorAll('*')].forEach(e => {
    if (!sicht(e)) return;
    const d = Math.round(e.getBoundingClientRect().right - innen);
    if (d > 1) raus.push((e.className || e.tagName) + ' +' + d + 'px "' + (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 18) + '"');
  });

  // Schrifgroessen nur bei Elementen mit eigenem, nicht-leerem Text
  const dunn = [];
  q('.card *').forEach(e => {
    const eig = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!eig || !sicht(e)) return;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if (fs < 11) dunn.push((e.className || e.tagName) + ' ' + fs.toFixed(1) + 'px');
  });

  // Klickflaechen der echten Knoepfe (keine Inline-Links im Fliesstext)
  const knapp = [];
  q('.card [data-x], .card .det-toggle, #toolbar button, #sort, #refresh').forEach(e => {
    if (!sicht(e)) return;
    const r = e.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) knapp.push((e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  });

  // Ampel-Stufenfarben aus tokens.css - die Trend-Leiste darf keine davon tragen
  const STUFEN = ['rgb(244, 197, 52)', 'rgb(245, 137, 47)', 'rgb(229, 72, 77)', 'rgb(63, 181, 107)'];
  const sec = document.querySelector('.tr-sec');
  let stufenFarben = [];
  if (sec) {
    const text = sec.textContent.replace(/\s+/g, ' ');
    stufenFarben = [...sec.querySelectorAll('*')].filter(e => {
      const cs = getComputedStyle(e);
      return STUFEN.some(c => cs.color === c || cs.backgroundColor === c || cs.borderTopColor === c);
    }).length;
  }
  return {
    horiz, raus: raus.slice(0, 3), ausCard: raus.length, dunn: dunn.slice(0, 4), dunnAnzahl: dunn.length, knapp: knapp.slice(0, 4), knappAnzahl: knapp.length,
    karte: card ? card.className : null,
    laedt: q('.card.loading').length,
    statusWort: (document.querySelector('.card .status-word') || {}).textContent || '',
    fenster: q('.ol-item').length,
    warnItem: q('.dwd-item').length,
    trendTage: sec ? sec.querySelectorAll('[data-tday]').length : 0,
    ansicht: sec ? sec.getAttribute('data-trv') : null,
    gear: (document.querySelector('.trv-gear') || {}).getBoundingClientRect
      ? (r => Math.round(r.width) + 'x' + Math.round(r.height))(document.querySelector('.trv-gear').getBoundingClientRect()) : null,
    karten: sec ? sec.querySelectorAll('.tr-k').length : 0,
    // Der Spielraum-Balken existiert nur, wenn die CSS ihn positioniert — ein
    // Zahlentest kann das nicht sehen (trend.js liefert nur top/height in px).
    balken: sec ? [...sec.querySelectorAll('.tr-k-ba i')].filter(i => {
      const r = i.getBoundingClientRect();
      return r.height > 1.5 && r.width > 1.5;
    }).length : 0,
    // Der Balken fuehlt sich nur als Aussage, wenn er einen Teil des Tracks
    // fuellt — mit zu großem Achs-Polster fraeße er sich auf 2 px zusammen.
    balkenFuellung: sec ? Math.max(...[...sec.querySelectorAll('.tr-k-ba')].map(e => {
      const t = e.getBoundingClientRect(), i = e.querySelector('i').getBoundingClientRect();
      return t.height ? Math.round(i.height / t.height * 100) / 100 : 0;
    })) : 0,
    balkenAchse: sec ? new Set([...sec.querySelectorAll('.tr-k-ba')].map(e => e.getAttribute('data-achse') || '')).size : -1,
    feldEinig: sec ? [...sec.querySelectorAll('.tr-k-f')].filter(e => /einig/.test(e.textContent)).length : 0,
    symbole: sec ? [...sec.querySelectorAll('.tr-k-s')].filter(e =>
      e.querySelector('svg path') || (e.textContent.trim() && e.textContent.trim() !== '—')).length : 0,
    // Symbole sind eigene SVGs (wxicons.js), keine Emojis: ein Emoji malt das
    // Betriebssystem, auf manchen Geraten einfarbig weiss — dann ist Niesel von
    // Schnee nicht zu unterscheiden. Die Farbe muss also aus unsern Dateien kommen.
    farbig: sec ? [...sec.querySelectorAll('.tr-k-s svg')].filter(v =>
      /fill="#(4a90d9|f0b429|eaf4fb|8ea6ba|c3d3e0|7fd6e8|9fb3c2)"/.test(v.innerHTML)).length : 0,
    trendDa: !!sec, stufenFarben,
    // Nowcast-Zeile: eigenes Symbol statt Emoji, und das Balken-Diagramm
    // daneben darf dadurch nicht in seiner Groesse geaendert werden.
    ncDa: !!document.querySelector('.nowcast'),
    ncSvg: !!document.querySelector('.nowcast .nc-i svg'),
    ncFarbe: (() => { const v = document.querySelector('.nowcast .nc-i svg');
      return v ? /#(4a90d9|f0b429|c3d3e0|8ea6ba|eaf4fb|9fb3c2|7fd6e8|dbe6f0)/.test(v.innerHTML) : false; })(),
    ncEmoji: (() => { const e = document.querySelector('.nowcast');
      return e ? /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(e.textContent) : false; })(),
    // Bild und Wort muessen dasselbe sagen: "Regen --" (faellt gerade) nur mit
    // einem Niederschlag-Symbol, "Kein Regen" nie mit einem. Die drei Farben
    // stecken nur im fallenden Teil der Symbole (Tropfen, Flocken, Blitz-Ersatz).
    ncNass: (() => { const v = document.querySelector('.nowcast .nc-i svg');
      return v ? /#(4a90d9|7fd6e8|eaf4fb)/.test(v.innerHTML) : null; })(),
    ncText: (document.querySelector('.nowcast') || {}).textContent || '',
    ncStreckung: (() => { const v = document.querySelector('.nc-svg');
      if (!v) return null; const b = v.getBoundingClientRect();
      return b.height ? Math.round(b.width / b.height * 10) / 10 : 0; })(),

    // Die zentrale Aussage der letzten drei Schritte: die Oberflaeche zeigt kein
    // Unicode-Emoji mehr. Ein Emoji malt das Betriebssystem — auf einem Gerat
    // ohne Farb-Emoji-Schrift ist es ein weisser Umriss, und Regen sieht aus wie
    // Schnee. Gezaehlt wird der GERENDERTE Text (innerText) und die Bild-Texte
    // der Knopfe (title, aria-label, placeholder), nicht document.title: der
    // Tab-Titel kann kein SVG sein, dort ist 🟡 die einzige Moglichkeit.
    emoji: (() => {
      // Ausnahmen: reine Textzeichen ohne Variation Selector. ✕ (Entfernen,
      // Schliessen) ist ein Malzeichen, kein Bild — ein SVG-Kreuz waere in
      // einem 30-px-Knopf schwerer zu treffen. ← → ↑ ↓ ▾ · sind Pfeile.
      // ✕ (2715) und ✓ (2713) sind Text-Malzeichen: monochrom, sie nehmen die
      // Textfarbe mit und werden NICHT als Farb-Emoji gezeichnet — genau das,
      // was wir bei den Wetterbildern wollten. ← → ↑ ↓ ▾ · sind Pfeile/zeichen.
      const ERLAUBT = new Set(['\u2715', '\u2713']);
      const TRIFFT = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/u;
      const funde = [];
      const bei = (wo, s) => {
        for (const ch of String(s || ''))
          if (TRIFFT.test(ch) && !ERLAUBT.has(ch)) funde.push(wo + ' ' + ch.codePointAt(0).toString(16));
      };
      bei('text', document.documentElement.innerText);
      document.querySelectorAll('[title],[aria-label],[placeholder]').forEach(e => {
        bei('title', e.getAttribute('title'));
        bei('aria', e.getAttribute('aria-label'));
        bei('ph', e.getAttribute('placeholder'));
      });
      return funde;
    })(),
    // Die UI-Zeichen sind da und nehmen die Farbe ihrer Zeile mit
    uiZeichen: document.querySelectorAll('svg[stroke="currentColor"]').length,

    fehlerKasten: !!document.querySelector('.card .err')
  };
};

async function lauf(browser, base, name, opts) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const jsFehler = [], netzFehler = [];
  page.on('console', m => { if (m.type() === 'error') jsFehler.push(m.text()); });
  page.on('pageerror', e => jsFehler.push('pageerror: ' + e.message));
  page.on('requestfailed', r => netzFehler.push('FEHLER ' + r.url().slice(0, 70)));
  page.on('response', r => { const u = r.url(); if (u.startsWith(base) && r.status() >= 400) netzFehler.push(r.status() + ' ' + u.replace(base, '/').slice(0, 70)); });

  await page.addInitScript(() => {
    try {
      localStorage.setItem('selfstorm.locations.v1', JSON.stringify([{ name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' }]));
      localStorage.setItem('selfstorm.sort', 'added');
    } catch (e) { }
  });

  // Alles nach draussen gemockt: der Test haengt nie an einer Live-API.
  await page.route(() => true, r => {
    const u = r.request().url();
    if (u.startsWith(base)) return r.continue();
    return r.fulfill({ status: 502, body: 'mock: kein echtes Netz im Rendering-Test' });
  });
  await page.route(u => /api\.open-meteo\.com\/v1\/forecast/.test(u), r => {
    const u = r.request().url();
    if (/forecast_days=12/.test(u)) {
      if (opts.trendAusfall) return r.fulfill({ status: 500, body: 'kaputt' });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fcTrend()) });
    }
    if (opts.hauptAusfall) return r.fulfill({ status: 500, body: 'kaputt' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fcMain(opts.sturm)) });
  });
  await page.route(u => /api\.brightsky\.dev\/alerts/.test(u), r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: opts.dwdAusfall ? 'kein json' : opts.dwd }));
  await page.route(u => /geoserver|maps\.dwd\.de/.test(u), r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"type":"FeatureCollection","features":[]}' }));

  await page.goto(base + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('.card:not(.loading)', { timeout: 25000 });
  await page.waitForTimeout(700);   // Nachlauf: spaete Nachladen und Konsolenmeldungen

  const m = await page.evaluate(MESS);
  const breite = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));

  // --- Karten-Zustand ---
  if (opts.hauptAusfall) {
    meld(/failed/.test(m.karte || ''), name + ': Ausfall wird als Ausfall gezeigt', m.karte);
    meld(m.fehlerKasten, name + ': Hinweistext statt stummer Karte');
    meld(m.laedt === 0, name + ': Karte hangt nicht im Ladezustand', 'laedt: ' + m.laedt);
  } else {
    meld(!!m.statusWort && !/Lädt/.test(m.statusWort), name + ': Statuswort gesetzt', JSON.stringify(m.statusWort));
    meld(!/failed/.test(m.karte || '') && !m.fehlerKasten, name + ': Karte zeigt Daten (kein "nicht abrufbar")', m.karte);
    meld(m.fenster === 3, name + ': drei 24-Stunden-Fenster', 'ol-item: ' + m.fenster);
    // Nowcast: eigenes SVG in unsern Farben, kein Emoji mehr, und das
    // Balken-Diagramm stretcht weiterhin ueber die Breite (Icon-Regel hin oder her).
    meld(m.ncDa, name + ': Nowcast-Zeile vorhanden');
    if (m.ncDa) {
      meld(m.ncSvg, name + ': Nowcast-Symbol ist ein eigenes SVG', 'nc-i svg: ' + m.ncSvg);
      meld(m.ncFarbe, name + ': Nowcast-Symbol traegt unsere Farben');
      meld(!m.ncEmoji, name + ': in der Nowcast-Zeile steht kein Emoji mehr');
      meld(!/^Regen\s*—/.test(m.ncText.trim()) || m.ncNass === true,
        name + ': "Regen —" (faellt gerade) zeigt ein Niederschlag-Symbol', JSON.stringify(m.ncText.trim().slice(0, 26)));
      meld(!/Kein Regen/.test(m.ncText) || m.ncNass === false,
        name + ': "Kein Regen" zeigt KEIN Niederschlag-Symbol', JSON.stringify(m.ncText.trim().slice(0, 26)));
      meld(m.ncStreckung === null || m.ncStreckung > 2,
        name + ': das Balken-Diagramm bleibt breiter als hoch (Icon-CSS fasst es nicht an)',
        'Breite/Hoehe: ' + m.ncStreckung);
    }
  }

  // --- Stufe ---
  if (opts.sturm) {
    const k = (m.karte || '').match(/lv-(\d)/);
    const lv = k ? num(+k[1]) : -1;
    meld(lv >= 3, name + ': Sturmlage ergibt Stufe 3+', 'lv: ' + lv);
    meld(m.warnItem >= 1, name + ': amtliche Warnung erscheint im Kasten', 'items: ' + m.warnItem);
  }

  // --- Trend-Leiste ---
  if (opts.trendAusfall) {
    meld(!m.trendDa, name + ': bei Trend-Ausfall fehlt nur die Leiste');
    meld(m.fenster === 3, name + ': Ampel bleibt bei Trend-Ausfall fertig', 'fenster: ' + m.fenster);
  } else if (!opts.hauptAusfall) {
    meld(m.trendDa, name + ': Trend-Leiste vorhanden');
    meld(m.trendTage === 8, name + ': Trend-Leiste zeigt Tag 5-12', 'Tage: ' + m.trendTage);
    meld(m.stufenFarben === 0, name + ': Trend-Leiste ohne Ampelfarben', 'Elemente: ' + m.stufenFarben);
    meld(m.ansicht === 'K', name + ': Ansicht K (Tageskarten) ist der Standard', 'Ansicht: ' + m.ansicht);
    meld(m.karten === 8, name + ': Tageskarten zeigen acht Karten', 'Karten: ' + m.karten);
    meld(m.symbole >= 3, name + ': ein Tag mit gleichem Code zeigt ein Symbol', 'Symbole: ' + m.symbole);
    meld(m.symbole === 0 || m.farbig >= Math.ceil(m.symbole * 0.6),
      name + ': die Symbole tragen Farbe aus unsern Dateien (kein weisses Emoji)',
      'farbig: ' + m.farbig + '/' + m.symbole);
    meld(m.balken === 8, name + ': jeder Tag hat einen sichtbaren Spielraum-Balken', 'Balken: ' + m.balken + '/8');
    meld(m.balkenFuellung >= 0.5, name + ': der waermste Tag fuellt mindestens die haelfte des Balkens', 'Fuellung: ' + m.balkenFuellung);
    meld(m.balkenAchse === 1, name + ': alle Balken teilen sich eine Achse', 'Achsen: ' + m.balkenAchse);
    meld(m.feldEinig >= 1, name + ': einiger Tag zeigt "einig" im grauen Feld', 'einig: ' + m.feldEinig);
    meld(m.gear === '30x30', name + ': Zahnrad ist ein 30x30-Tipp-Ziel', m.gear);

    // --- Ansichten-Umschalter: fuelf Lesarten, Auswahl bleibt ---
    await page.click('.trv-gear');
    await page.waitForSelector('.trv-menu:not([hidden])', { timeout: 4000 });
    const men = await page.evaluate(() => ({
      eintraege: [...document.querySelectorAll('.trv-pick')].map(b => b.dataset.trv),
      gewaehlt: (document.querySelector('.trv-pick[aria-checked=true]') || {}).dataset?.trv || null,
      gruppen: [...document.querySelectorAll('.trv-g')].map(e => e.textContent.trim()),
      menuBreite: Math.round(document.querySelector('.trv-menu').getBoundingClientRect().right),
      karteBreite: Math.round(document.querySelector('.card').getBoundingClientRect().right)
    }));
    // Zwei Ansichten in zwei Abschnitten — die zehn frieren nicht irgendwo mit.
    meld(men.eintraege.join('') === 'KD', name + ': Popup zeigt genau K und D', men.eintraege.join(','));
    meld(men.gruppen.length === 2, name + ': Popup gliedert in zwei Abschnitte', men.gruppen.join(' / '));
    meld(men.gewaehlt === 'K', name + ': Popup markiert die aktuelle Ansicht', men.gewaehlt);
    meld(men.menuBreite <= men.karteBreite + 1, name + ': Popup bleibt in der Kartenbreite',
      men.menuBreite + ' vs ' + men.karteBreite);

    for (const id of ['D', 'K']) {
      await page.click('.trv-pick[data-trv="' + id + '"]');
      await page.waitForFunction(a => document.querySelector('.tr-sec')?.getAttribute('data-trv') === a,
        id, { timeout: 4000 }).catch(() => { });
      const u = await page.evaluate(() => {
        const sec = document.querySelector('.tr-sec');
        const STUFEN = ['rgb(244, 197, 52)', 'rgb(245, 137, 47)', 'rgb(229, 72, 77)', 'rgb(63, 181, 107)'];
        const farben = sec ? [...sec.querySelectorAll('*')].filter(e => {
          const cs = getComputedStyle(e);
          return STUFEN.some(c => cs.color === c || cs.backgroundColor === c || cs.borderTopColor === c);
        }).length : -1;
        const q = s => [...document.querySelectorAll(s)];
        const dunn = q('.tr-sec *').filter(e => {
          const eig = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
          const r = e.getBoundingClientRect();
          return eig && r.width > 0 && parseFloat(getComputedStyle(e).fontSize) < 11;
        }).length;
        const innen = document.querySelector('.card').getBoundingClientRect().right
          - parseFloat(getComputedStyle(document.querySelector('.card')).paddingRight || 0);
        const raus = sec ? [...sec.querySelectorAll('*')].filter(e => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && Math.round(r.right - innen) > 1;
        }).length : -1;
        return {
          ansicht: sec ? sec.getAttribute('data-trv') : null,
          tage: sec ? sec.querySelectorAll('[data-tday]').length : 0,
          text: sec ? sec.textContent.replace(/\s+/g, ' ').length : 0,
          farben, dunn, raus,
          sichtbar: sec ? sec.getBoundingClientRect().height > 40 : false,
          saved: localStorage.getItem('selfstorm.trendview.v1')
        };
      });
      meld(u.ansicht === id, name + ': Ansicht ' + id + ' gewaehlt', 'data-trv: ' + u.ansicht);
      meld(u.tage === 8, name + ': Ansicht ' + id + ' zeigt alle acht Tage', 'Tage: ' + u.tage);
      meld(u.sichtbar && u.text > 120, name + ': Ansicht ' + id + ' ist gefüllt und sichtbar',
        'Höhe: ' + u.sichtbar + ', Text: ' + u.text);
      meld(u.farben === 0, name + ': Ansicht ' + id + ' ohne Ampelfarbe', 'Elemente: ' + u.farben);
      meld(u.dunn === 0, name + ': Ansicht ' + id + ': kein Text unter 11 px', 'Elemente: ' + u.dunn);
      meld(u.raus === 0, name + ': Ansicht ' + id + ': nichts über die Kartenkante', 'Elemente: ' + u.raus);
      meld(u.saved === id, name + ': Ansicht ' + id + ' bleibt im Browser gemerkt', 'saved: ' + u.saved);
      await page.click('.trv-gear');
      await page.waitForSelector('.trv-menu:not([hidden])', { timeout: 4000 });
    }
    // Auswahl muss einen Neuen Ladevorgang ueberleben — sonst ist das Merken
    // nur ein Zustand bis zum ersten Umblättern.
    await page.click('.trv-pick[data-trv="D"]');
    await page.waitForFunction(() => document.querySelector('.tr-sec')?.getAttribute('data-trv') === 'D', { timeout: 4000 }).catch(() => { });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.card:not(.loading)', { timeout: 25000 });
    await page.waitForTimeout(500);
    const rl = await page.evaluate(() => ({
      ansicht: (document.querySelector('.tr-sec') || {}).getAttribute?.('data-trv') || null,
      tage: document.querySelectorAll('.tr-sec [data-tday]').length,
      note: (document.querySelector('.tr-sec .tr-note') || {}).textContent || ''
    }));
    meld(rl.ansicht === 'D', name + ': Ansicht überlebt ein Neuladen', 'nach Reload: ' + rl.ansicht);
    meld(rl.tage === 8, name + ': Nach dem Neuladen wieder acht Tage', 'Tage: ' + rl.tage);
    meld(/keine Warnung/.test(rl.note), name + ': Kopfnote bleibt beim Mittelkurs-Hinweis', rl.note);
    // Wer vor diesem Update eine der zehn alten Ansichten gewaehlt hatte, hat sie
    // immer noch im Browser stehen. Die App darf daran nicht haengen bleiben —
    // sie faellt sichtbar auf den Standard K zurueck.
    await page.evaluate(() => localStorage.setItem('selfstorm.trendview.v1', 'A'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.card:not(.loading)', { timeout: 25000 });
    await page.waitForTimeout(500);
    const alt = await page.evaluate(() => (document.querySelector('.tr-sec') || {}).getAttribute?.('data-trv') || null);
    meld(alt === 'K', name + ': eine alte Auswahl (A) faellt auf K zurueck', 'Ansicht: ' + alt);
    // Fuer die übrigen Messungen und Screenshots zurueck auf den Standard
    await page.evaluate(() => localStorage.removeItem('selfstorm.trendview.v1'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.card:not(.loading)', { timeout: 25000 });
    await page.waitForTimeout(500);
    // Ampel und die anderen Sektionen durcheinander nicht leiden
    const nach = await page.evaluate(MESS);
    meld(nach.fenster === 3, name + ': Ampel bleibt bei drei Fenstern', 'ol-item: ' + nach.fenster);
    meld(!/failed/.test(nach.karte || ''), name + ': Karte bleibt nach dem Umschalten fertig');
  }

  // --- Layout bei vier Breiten ---
  for (const [w, label] of [[360, '360'], [390, '390'], [834, '834'], [1440, '1440']]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(320);
    const x = await page.evaluate(MESS);
    meld(x.horiz <= 1, name + ' @' + label + 'px: kein horizontaler Uberlauf', 'Seite: ' + x.horiz + 'px, Karte: ' + x.ausCard + ' Element(e)');
    meld(x.ausCard === 0, name + ' @' + label + 'px: nichts ragt ueber die Kartenkante', x.raus.join(' | ') || 'keins');
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForTimeout(250);
  const final = await page.evaluate(MESS);
  meld(final.dunnAnzahl === 0, name + ': kein Text unter 11 px', final.dunn.join(', ') || 'keiner');
  meld(final.knappAnzahl === 0, name + ': keine Klickflaeche unter 24 px', final.knapp.join(', ') || 'keine');

  // --- Fehler ---
  // Der Browser protokolliert einen 500er selbst; das ist kein ungefangener
  // JavaScript-Fehler. Gezaehlt werden nur echte JS-Fehler aus unserem Code.
  let echtJs = jsFehler.filter(t => !/Failed to load resource/.test(t));
  if (opts.hauptAusfall) {
    // app.js protokolliert einen Abruf-Ausfall bewusst in der Konsole. Erwartet
    // ist genau diese eine Meldung — alles andere waere ein echter Fehler.
    const gemeldet = echtJs.filter(t => /SelfStorm:/.test(t));
    meld(gemeldet.length >= 1, name + ': Abruf-Ausfall wird protokolliert', gemeldet.length ? 'ja' : 'keine Meldung');
    echtJs = echtJs.filter(t => !/SelfStorm: Error: HTTP 500/.test(t));
  }
  meld(echtJs.length === 0, name + ': keine JavaScript-Fehler', echtJs.slice(0, 2).join(' | ') || 'sauber');
  // Kein Unicode-Emoji in der Oberflaeche — Begruendung beim Messen (emoji:).
  // Gilt fuer jedes Szenario, auch Ausfall: ein Hinweistext aus einer andern
  // Zeile soll nicht ploetzlich ein Emoji zeigen.
  // Bekannte Grenze: die Radar-Karte malt ihre Symbole mit fillText IN einen
  // Canvas. Ein Canvas haelt Pixel, kein SVG, und sein Inhalt steht in keinem
  // Textknoten — diese Pruefung kann ihn per Bauart nicht sehen. Geprueft wird
  // alles, was die Oberflaeche als Text und Bild im DOM zeigt.
  meld(m.emoji.length === 0, name + ': Oberflaeche zeigt kein Unicode-Emoji',
    m.emoji.slice(0, 6).join(', ') || 'sauber');
  meld(netzFehler.length === 0, name + ': keine fehlende eigene Datei', netzFehler.slice(0, 2).join(' | ') || 'sauber');

  await page.screenshot({ path: path.join(ROOT, 'shot', 'img', 'ci-' + name.replace(/[^\w-]/g, '') + '.png') });
  await page.close();
  return { js: echtJs.length, netz: netzFehler.length, ...m, breite };
}

(async () => {
  const srv = await serverStart();
  const base = 'http://127.0.0.1:' + srv.address().port;
  let browser;
  try {
    browser = await PW.chromium.launch({ args: ['--no-sandbox'] });
  } catch (e) {
    srv.close();
    ausstieg('Chromium nicht installiert (npx playwright install chromium)');
  }
  try {
    await lauf(browser, base, 'Sturmlage', { sturm: true, dwd: dwdSevere });
    await lauf(browser, base, 'ruhige Lage', { sturm: false, dwd: dwdLeer });
    await lauf(browser, base, 'Trend-Ausfall', { sturm: false, dwd: dwdLeer, trendAusfall: true });
    await lauf(browser, base, 'Haupt-Ausfall', { sturm: false, dwd: dwdLeer, hauptAusfall: true });
  } catch (e) {
    meld(false, 'Test lief durch', e.message.slice(0, 160));
  }
  await browser.close(); srv.close();

  console.log(erg.map(x => x.text).join('\n'));
  const fails = erg.filter(x => !x.ok).length;
  console.log('\n' + erg.length + ' Pruefungen, ' + fails + ' Fehler');
  process.exit(fails ? 1 : 0);
})();

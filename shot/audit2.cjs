// Tieferer Blick: Uberlauf-Suender, Trend-Etikedetten, Text-Hierarchie, Werkzeugleiste, Suche-Popup.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const URL = process.argv[2] || 'https://wetter.selfcoder.de/';
const exe = process.env.EXE;
const LOCS = [
  { name: 'Berlin', lat: 52.52, lon: 13.405, sub: 'Berlin, Deutschland' },
  { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'Hamburg, Deutschland' },
  { name: 'Oberstdorf', lat: 47.4, lon: 10.27, sub: 'Bayern, Deutschland' }
];
const VIEWS = [
  { key: 'desktop', width: 1440, height: 900 },
  { key: 'tablet', width: 834, height: 1112 },
  { key: 'handy', width: 390, height: 844 }
];

const PROBE = `(() => {
  const r = el => { const b = el.getBoundingClientRect(); return { x:Math.round(b.left), y:Math.round(b.top+scrollY), w:Math.round(b.width), h:Math.round(b.height), right:Math.round(b.right) }; };
  const sel = el => { let s = el.tagName.toLowerCase();
    if (el.id) s += '#'+el.id; else if (typeof el.className==='string' && el.className.trim()) s += '.'+el.className.trim().split(/\\s+/)[0];
    return s; };
  const txt = el => (el.childNodes.length && [...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))
    ? [...el.childNodes].filter(n=>n.nodeType===3&&n.textContent.trim()).map(n=>n.textContent.trim()).join(' ').slice(0,42) : '';

  // 1) Uberlauf-Suender in den Karten
  const suender = [];
  for (const card of document.querySelectorAll('#list .card')) {
    const cb = card.getBoundingClientRect();
    for (const el of card.querySelectorAll('*')) {
      const b = el.getBoundingClientRect();
      if (b.right > cb.right + 1 && b.width > 0) {
        suender.push({ karte: card.id, el: sel(el), rechts_ueber: Math.round(b.right - cb.right),
          sw: el.scrollWidth, cw: el.clientWidth, ow: getComputedStyle(el).overflowX,
          t: (el.textContent||'').replace(/\\s+/g,' ').trim().slice(0,44) });
      }
    }
  }

  // 2) Werkzeugleiste
  const tb = document.querySelector('#toolbar');
  const tbInfo = tb && tb.offsetParent ? (() => { const o = r(tb);
    return { box:o, kinder:[...tb.children].map(c => ({ el: sel(c), ...r(c), text:(c.innerText||'').replace(/\\s+/g,' ').trim().slice(0,30) })) }; })() : 'versteckt';

  // 3) Band mit langem Ereignisnamen nachbauen (nur im Pruef-Durchlauf)
  const band = document.querySelector('#band');
  let bandTest = null;
  if (band) {
    const alt = band.cloneNode(true);
    alt.style.position='absolute'; alt.style.left='-9999px'; alt.hidden=false;
    const main = alt.querySelector('.band-main');
    if (main) main.innerHTML = '<b>UNWETTER</b> in Sankt Augustin <span class="band-x">Schwere Gewitter, moglicherweise Orkan</span><span class="band-sum">1 UNWETTER · 2 Warnung · 3 ruhig</span>';
    const go = alt.querySelector('.band-go'); if (go) go.textContent = 'zur Karte';
    document.body.appendChild(alt);
    const b = alt.getBoundingClientRect(); const m = main.getBoundingClientRect();
    bandTest = { w:Math.round(b.width), h:Math.round(b.height), main_h:Math.round(m.height),
      text: alt.innerText.replace(/\\s+/g,' ').trim().slice(0,140) };
    alt.remove();
  }

  // 4) Text-Hierarchie der ersten Karte
  const c1 = document.querySelector('#list .card');
  const hier = [];
  if (c1) for (const el of c1.querySelectorAll('*')) {
    const t = txt(el); if (!t) continue; const cs = getComputedStyle(el);
    if (el.offsetParent === null && cs.position !== 'fixed') continue;
    const b = el.getBoundingClientRect(); if (!b.height) continue;
    hier.push({ y: Math.round(b.top + scrollY), x: Math.round(b.left), fs: parseFloat(cs.fontSize).toFixed(1),
      fw: cs.fontWeight, c: cs.color.replace('rgb(','').replace(')',''), e: sel(el), t });
  }

  // 5) Trend-Box + Stufen-Etikedetten
  const tbox = document.querySelector('#list .trend-box');
  const trend = tbox ? (() => { const o = r(tbox);
    const thr = [...tbox.parentElement.querySelectorAll('.tb-thr')].map(e => { const b = e.getBoundingClientRect();
      return { t: e.textContent.trim(), x: Math.round(b.left - o.x), y: Math.round(b.top - o.top), w: Math.round(b.width), h: Math.round(b.height) }; });
    const line = tbox.querySelector('svg polyline, svg path');
    return { box:o, svg: tbox.querySelector('svg') ? r(tbox.querySelector('svg')) : null,
      kurve: line ? { bbox: line.getBBox ? { x:Math.round(line.getBBox().x), w:Math.round(line.getBBox().width) } : null } : null, thr }; })() : 'keine Trend-Box';

  // 6) Deutschland-Karte: Teilstuecke
  const dk = document.querySelector('#dekarte');
  const dkInfo = dk ? (() => { const o = r(dk); const teile = {};
    for (const s of ['.dk-top','canvas','.dk-body','.dk-side','.dk-strip','.dk-days','.bbk-panel','.bbk-list','.dk-foot','.dk-speed']) {
      const e = dk.querySelector(s); if (e && e.offsetParent !== null) teile[s] = r(e); }
    return { box:o, teile }; })() : 'keine Karte';

  // 7) Reihenfolge Leerzustand
  const mid = document.querySelector('#mid');
  const reihen = mid ? [...mid.children].map(c => sel(c) + ' y=' + Math.round(c.getBoundingClientRect().top + scrollY) + (c.offsetParent===null?' (versteckt)':'')) : [];

  return { viewport: innerWidth+'x'+innerHeight, suender: suender.slice(0,8), toolbar: tbInfo, bandTest,
    hier: hier.slice(0,26), trend, karte: dkInfo, reihenfolge: reihen,
    horizontal: document.documentElement.scrollWidth > document.documentElement.clientWidth };
})()`;

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const v of VIEWS) {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, locale: 'de-DE', isMobile: v.width < 700, hasTouch: v.width < 700 });
    await ctx.addInitScript(l => { try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(l)); } catch (e) {} }, LOCS);
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(9000);
    const out = { key: v.key };
    out.zugeschlagen = await page.evaluate(PROBE);
    // alles aufklappen
    const n = await page.evaluate(() => { let i = 0; for (const b of document.querySelectorAll('.det-toggle')) { if (b.getAttribute('aria-pressed') !== 'true') { b.click(); i++; } } return i; });
    await page.waitForTimeout(900);
    out.aufgeklappt = await page.evaluate(PROBE);
    out.getappt = n;
    // Suche antippen
    await page.fill('#q', 'Köln');
    await page.waitForTimeout(2200);
    out.suche = await page.evaluate(() => { const res = document.querySelector('#results');
      if (!res || res.offsetParent === null) return 'kein Popup';
      const items = [...res.querySelectorAll('*')].filter(e => e.innerText && e.innerText.trim() && e.children.length === 0).slice(0, 3);
      return { box: (b => ({ x:Math.round(b.left), y:Math.round(b.top+scrollY), w:Math.round(b.width), h:Math.round(b.height) }))(res.getBoundingClientRect()),
        eintrag: items.map(i => (i.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60)),
        zeilen: items.length };
    });
    fs.writeFileSync(path.join(__dirname, 'report', v.key + '-tief.json'), JSON.stringify(out, null, 1), 'utf8');
    console.log(v.key + ': Uberlauf-Suender ' + out.zugeschlagen.suender.length + ', Details geoeffnet ' + n + ', Suche: ' + (out.suche.eintrag ? out.suche.eintrag[0] : out.suche));
    await ctx.close();
  }
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

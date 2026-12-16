// Zielgerichtet: BBK-Liste-Position, Band-Umbuch im .mid, Kandidaten-Fixes messen.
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

const BBK = `(() => {
  const box = el => { const b = el.getBoundingClientRect(); return {y:Math.round(b.top+scrollY),h:Math.round(b.height),x:Math.round(b.left),w:Math.round(b.width),bottom:Math.round(b.bottom+scrollY)}; };
  const list = document.querySelector('.bbk-list');
  const chain = [];
  let n = list;
  while (n && n !== document.documentElement) { const cs = getComputedStyle(n);
    chain.push({ el: n.tagName.toLowerCase() + (n.id?'#'+n.id:'') + (typeof n.className==='string'&&n.className.trim()?'.'+n.className.trim().split(/\\s+/).join('.'):''),
      ...box(n), overflowY: cs.overflowY, display: cs.display, pos: cs.position, sh: n.scrollHeight, ch: n.clientHeight });
    n = n.parentElement; }
  const foot = document.querySelector('footer');
  const dk = document.querySelector('#dekarte');
  const mittig = list ? list.getBoundingClientRect() : null;
  const treffer = mittig ? document.elementFromPoint(mittig.left + mittig.width/2, Math.min(innerHeight-1, mittig.top + 20)) : null;
  return {
    dokHoehe: document.documentElement.scrollHeight,
    dekarte: dk ? box(dk) : null,
    dekarteOverflow: dk ? getComputedStyle(dk).overflow : null,
    footer: foot ? box(foot) : null,
    liste: list ? box(list) : null,
    listeSichtbar: list ? (list.offsetParent !== null) && (list.getBoundingClientRect().height > 0) : false,
    treffer_im_Listenmittig: treffer ? treffer.tagName.toLowerCase() + (treffer.className?'.'+String(treffer.className).split(' ')[0]:'') : null,
    kette: chain
  };
})()`;

const BAND = `(() => {
  const mid = document.querySelector('#mid'); if (!mid) return 'kein .mid';
  const band = document.querySelector('#band'); if (!band) return 'kein Band';
  const alt = band.cloneNode(true); alt.hidden = false;
  const main = alt.querySelector('.band-main');
  if (main) main.innerHTML = '<b>UNWETTER</b> in Sankt Augustin <span class="band-x">Schwere Gewitter, moeglicherweise Orkanböen</span><span class="band-sum">1 UNWETTER · 2 Warnung · 3 ruhig · 1 ohne Daten</span>';
  mid.insertBefore(alt, band.nextSibling);
  const b = alt.getBoundingClientRect(); const m = main.getBoundingClientRect();
  const go = alt.querySelector('.band-go'); const g = go ? go.getBoundingClientRect() : null;
  const sum = alt.querySelector('.band-sum'); const s = sum && sum.offsetParent ? sum.getBoundingClientRect() : null;
  const out = { band: {w:Math.round(b.width),h:Math.round(b.height)}, main:{w:Math.round(m.width),h:Math.round(m.height)},
    button: g ? {w:Math.round(g.width),h:Math.round(g.height)} : null,
    sum_sichtbar: !!s, sum: s ? {w:Math.round(s.width),h:Math.round(s.height)} : null };
  alt.remove(); return out;
})()`;

const OLTEST = `(() => {
  const out = {};
  const mess = () => { let max = 0, wo = '';
    for (const el of document.querySelectorAll('.ol-word')) { const c = el.closest('.card');
      const d = el.getBoundingClientRect().right - (c.getBoundingClientRect().right - parseFloat(getComputedStyle(c).paddingRight || 0));
      if (d > max) { max = d; wo = el.textContent.trim() + ' @' + Math.round(parseFloat(getComputedStyle(el).fontSize)) + 'px'; } }
    return { ueber_px: Math.round(max), wo }; };
  out.ist = mess();
  const s = document.createElement('style'); document.head.appendChild(s);
  const variante = (css) => { s.textContent = css; const r = mess(); return r; };
  out.k1_kleiner = variante('@media(max-width:520px){.ol-word{font-size:.78rem;letter-spacing:0}}');
  out.k2_klein_und_kursivfrei = variante('@media(max-width:520px){.ol-word{font-size:.78rem;letter-spacing:0;text-transform:none}}');
  out.k3_nur_klein = variante('@media(max-width:520px){.ol-word{font-size:.72rem}}');
  out.k4_minmax0 = variante('@media(max-width:520px){.ol-item{min-width:0}.ol-word{font-size:clamp(.66rem,3vw,.88rem);letter-spacing:-.01em}}');
  s.remove();
  return out;
})()`;

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const w of [1440, 834, 390, 360]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: 'de-DE' });
    await ctx.addInitScript(l => { try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(l)); } catch (e) {} }, LOCS);
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(9000);
    const bbk = await page.evaluate(BBK);
    const band = await page.evaluate(BAND);
    const ol = await page.evaluate(OLTEST);
    fs.writeFileSync(path.join(__dirname, 'report', 'fix-' + w + '.json'), JSON.stringify({ bbk, band, ol }, null, 1), 'utf8');
    console.log('--- ' + w + 'px ---');
    console.log('  Band lang: ' + JSON.stringify(band));
    console.log('  Outlook:   ' + JSON.stringify(ol));
    console.log('  BBK: dok=' + bbk.dokHoehe + ' dekarte=' + JSON.stringify(bbk.dekarte) + ' overflow=' + bbk.dekarteOverflow);
    console.log('       liste=' + JSON.stringify(bbk.liste) + ' sichtbar=' + bbk.listeSichtbar + ' fuess=' + JSON.stringify(bbk.footer) + ' treffer=' + bbk.treffer_im_Listenmittig);
    for (const c of bbk.kette.slice(0, 6)) console.log('       kette: ' + c.el + ' y=' + c.y + ' h=' + c.h + ' sh/ch=' + c.sh + '/' + c.ch + ' overflowY=' + c.overflowY + ' display=' + c.display + ' pos=' + c.pos);
    await ctx.close();
  }
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

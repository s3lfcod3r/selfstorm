// Temporer Layout-Audit (wird NICHT committet): sieht die Seite nicht mit Augen,
// sondern misst sie im echten Chromium-Layout.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const URL = process.argv[2] || 'https://wetter.selfcoder.de/';
const OUT = path.join(__dirname, 'report');
const exe = process.env.EXE;
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const LOCS = [
  { name: 'Berlin', lat: 52.52, lon: 13.405, sub: 'Berlin, Deutschland' },
  { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'Hamburg, Deutschland' },
  { name: 'Oberstdorf', lat: 47.4, lon: 10.27, sub: 'Bayern, Deutschland' }
];

const VIEWS = [
  { key: 'desktop-1440', width: 1440, height: 900 },
  { key: 'laptop-1280', width: 1280, height: 800 },
  { key: 'ipad-quer-1024', width: 1024, height: 768 },
  { key: 'ipad-hoch-834', width: 834, height: 1112 },
  { key: 'pixel-412', width: 412, height: 892 },
  { key: 'iphone-390', width: 390, height: 844 },
  { key: 'klein-360', width: 360, height: 740 }
];

function parse(c) {
  const m = (c || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(',').map(s => parseFloat(s.trim()));
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}

const PROBE = `(() => {
  const num = v => parseFloat(v) || 0;
  const lum = (r,g,b) => { const f = v => { v/=255; return v<=0.03928? v/12.92 : Math.pow((v+0.055)/1.055,2.4); };
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b); };
  const cl = v => Math.max(0, Math.min(255, Math.round(v)));
  const rgbOf = c => { c = (c||'').trim();
    let m = c.match(/^#([0-9a-f]{3,8})$/i);
    if (m) { let h = m[1]; if (h.length===3) h = h.split('').map(x=>x+x).join('');
      return { r: cl(parseInt(h.slice(0,2),16)), g: cl(parseInt(h.slice(2,4),16)), b: cl(parseInt(h.slice(4,6),16)),
        a: h.length===8 ? parseInt(h.slice(6,8),16)/255 : 1 }; }
    m = c.match(/^rgba?\\(([^)]+)\\)/i);
    if (m) { const p = m[1].replace(/\\//g,' ').split(/[\\s,]+/).filter(x=>x!=='').map(x => x==='none'?0:parseFloat(x));
      return { r: cl(p[0]), g: cl(p[1]), b: cl(p[2]), a: p.length>3 ? p[3] : 1 }; }
    m = c.match(/^color\\(\\s*[\\w-]+\\s+([^)]+)\\)/i);
    if (m) { const p = m[1].replace(/\\//g,' ').split(/[\\s,]+/).filter(x=>x!=='').map(x => x==='none'?0:parseFloat(x));
      if (p.length < 3 || p.some(v => isNaN(v))) return null;
      return { r: cl(p[0]*255), g: cl(p[1]*255), b: cl(p[2]*255), a: p.length>3 ? p[3] : 1 }; }
    return null; };
  const blend = (fg,bg) => ({ r: fg.r*fg.a + bg.r*(1-fg.a), g: fg.g*fg.a + bg.g*(1-fg.a), b: fg.b*fg.a + bg.b*(1-fg.a) });
  const bgOf = el => { let n = el, stack = [];
    while (n && n.nodeType === 1) { const c = rgbOf(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) stack.push(c); n = n.parentElement; }
    if (!stack.length) return {r:13,g:17,b:23};
    let out = {r:13,g:17,b:23};
    for (let i = stack.length-1; i >= 0; i--) out = blend(stack[i], out);
    return out; };
  const path = el => { let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id; else if (el.className && typeof el.className === 'string') s += '.' + el.className.trim().split(/\\s+/).slice(0,2).join('.');
    const p = el.parentElement; if (p && p.parentElement) s = path(p) + ' > ' + s; return s; };
  const vis = el => { const s = getComputedStyle(el); if (s.display==='none'||s.visibility==='hidden'||num(s.opacity)<0.05) return false;
    const r = el.getBoundingClientRect(); return r.width>0 && r.height>0; };

  const smallFont = [], lowContrast = [], clipped = [], smallTap = [], overlaps = [], farbwarn = [];
  const textEls = [];

  const all = [...document.querySelectorAll('body *')];
  for (const el of all) {
    if (!vis(el)) continue;
    const own = [...el.childNodes].filter(n => n.nodeType===3 && n.textContent.trim()).map(n=>n.textContent.trim()).join(' ');
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (own) {
      const fs = num(cs.fontSize);
      const fw = cs.fontWeight;
      const fg = rgbOf(cs.color), bg = bgOf(el);
      let ratio = 99;
      if (fg && bg) {
        const L1 = lum(Math.round(fg.r),Math.round(fg.g),Math.round(fg.b)), L2 = lum(Math.round(bg.r),Math.round(bg.g),Math.round(bg.b));
        ratio = (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
      } else { farbwarn.push(cs.color + ' @ ' + own.slice(0,20)); }
      const large = fs >= 24 || (fs >= 18.66 && num(fw) >= 700);
      textEls.push({ t: own.slice(0,48), y: Math.round(r.top + scrollY), x: Math.round(r.left), h: Math.round(r.height),
        fs: +fs.toFixed(1), fw: num(fw), col: cs.color, c: +ratio.toFixed(2), sel: path(el) });
      if (fs < 11) smallFont.push({ fs:+fs.toFixed(1), t: own.slice(0,32), sel: path(el) });
      if (ratio < (large ? 3 : 4.5)) lowContrast.push({ c:+ratio.toFixed(2), fs:+fs.toFixed(1), needed: large?3:4.5, t: own.slice(0,32), col: cs.color, sel: path(el) });
    }
    if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'visible')
      clipped.push({ what:'waagerecht', sw: el.scrollWidth, cw: el.clientWidth, t: (el.textContent||'').trim().slice(0,32), sel: path(el) });
    if (el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflowY !== 'visible')
      clipped.push({ what:'senkrecht', sh: el.scrollHeight, ch: el.clientHeight, t: (el.textContent||'').trim().slice(0,32), sel: path(el) });
    const it = el.matches('a,button,input,select,summary,[role=button]');
    if (it && !el.disabled && (r.height < 34 || r.width < 30))
      smallTap.push({ w: Math.round(r.width), h: Math.round(r.height), t: (el.textContent||el.title||el.getAttribute('aria-label')||'').trim().slice(0,26), sel: path(el) });
  }

  // Label-Kollisionen im Trendverlauf
  const thr = [...document.querySelectorAll('.tb-thr')];
  for (let i=0;i<thr.length;i++) for (let j=i+1;j<thr.length;j++) {
    const a=thr[i].getBoundingClientRect(), b=thr[j].getBoundingClientRect();
    if (a.bottom>b.top && a.right>b.left) overlaps.push({was:'tb-thr unter sich', a:thr[i].textContent.trim(), b:thr[j].textContent.trim(),
      ueberschneidung_px: Math.round(Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))});
  }
  // Trend-Label vs. Kurve (svg)
  const svg = document.querySelector('#list .card svg, .trend svg, .tb');
  if (svg && thr.length) { const s = svg.getBoundingClientRect(); const a = thr[0].getBoundingClientRect();
    overlaps.push({was:'tb-thr vs svg', deckung_x_px: Math.round(Math.min(a.right,s.right)-Math.max(a.left,s.left)),
      rel_svg: 'label x '+Math.round(a.left-s.left)+'..'+Math.round(a.right-s.left)+' von '+Math.round(s.width)+'px'}) }

  // Layout-Spalte von oben nach unten (nur Top-Level-Struktur)
  const cols = ['#hdr,.head','form,.search','#toolbar','#band','#list','#emptyState','#dekarte','footer','.foot']
  const frame = [];
  for (const el of all) { if (!vis(el)) continue; const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0 && own0(el)) frame.push({ sel: shortSel(el), y: Math.round(r.top), h: Math.round(r.height), t: (el.innerText||'').replace(/\\s+/g,' ').trim().slice(0,60) }); }
  function own0(el){ return el.parentElement === document.body || ['MAIN','FORM','SECTION','HEADER','FOOTER','NAV'].includes(el.tagName); }
  function shortSel(el){ let s = el.tagName.toLowerCase(); if (el.id) s+='#'+el.id; else if (typeof el.className==='string'&&el.className.trim()) s+='.'+el.className.trim().split(/\\s+/)[0]; return s; }

  const band = document.querySelector('#band');
  const bandInfo = band && !band.hidden ? (() => { const r = band.getBoundingClientRect(); const kids = [...band.children].map(k => { const kr = k.getBoundingClientRect();
      return { sel: shortSel(k), w: Math.round(kr.width), h: Math.round(kr.height), oben: Math.round(kr.top - r.top) }; });
    return { w: Math.round(r.width), h: Math.round(r.height), text: band.innerText.replace(/\\s+/g,' ').trim().slice(0,120), kinder: kids }; })() : { versteckt: true };

  const firstCard = document.querySelector('#list .card');
  const cardInfo = firstCard ? (() => { const r = firstCard.getBoundingClientRect();
    const grab = s => { const e = firstCard.querySelector(s); if (!e) return null; const k = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      return { w: Math.round(k.width), h: Math.round(k.height), fs: cs.fontSize, col: cs.color, t: (e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,40) }; };
    return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top + scrollY),
      stufe: grab('.lvl, .badge, .status, .lamp'), name: grab('h2,h3,.name,.cname'),
      toggles: [...firstCard.querySelectorAll('.det-toggle')].length }; })() : null;

  return {
    viewport: innerWidth + 'x' + innerHeight,
    dok_hoehe: document.documentElement.scrollHeight,
    horizontaler_Scroll: document.documentElement.scrollWidth > document.documentElement.clientWidth
      ? document.documentElement.scrollWidth + ' > ' + document.documentElement.clientWidth : 'nein',
    band: bandInfo, karte: cardInfo,
    leerzustand: (() => { const e = document.querySelector('#emptyState'), d = document.querySelector('#dekarte');
      if (!e || !d) return 'fehlt'; const a = e.getBoundingClientRect(), b = d.getBoundingClientRect();
      return (e.offsetParent===null ? 'emptyState versteckt' : 'emptyState y='+Math.round(a.top)) + ' | ' +
             (d.offsetParent===null ? 'Karte versteckt' : 'Karte y='+Math.round(b.top)) + ' | ' +
             (a.top < b.top ? 'Karte UNTER Text' : 'Karte UEBER Text (order -1 wirkt)'); })(),
    kleine_Schrift: kleine(smallFont), farben: [...new Set(farbwarn)].slice(0,6), kontrast: lowContrast.slice(0,12),
    abgeschnitten: clipped.slice(0,10), kleine_taps: smallTap.slice(0,10), kollisionen: overlaps.slice(0,6),
    oben_sichtbar: frame.slice(0,14),
    text_groessen: verteilung(textEls)
  };
  function kleine(a){ const m = new Map(); for (const x of a) { const k = x.fs + 'px @ ' + x.sel; m.set(k, (m.get(k)||0)+1); }
    return [...m.entries()].slice(0,10).map(([k,v]) => k + (v>1 ? ' x'+v : '')); }
  function verteilung(t){ const c = {}; for (const x of t) { const k = x.fs; c[k] = (c[k]||0)+1; }
    return Object.keys(c).sort((a,b)=>a-b).map(k => k+'px:'+c[k]).join(' '); }
})()`;

async function run(browser, view, filled) {
  const ctx = await browser.newContext({
    viewport: { width: view.width, height: view.height }, locale: 'de-DE', timezoneId: 'Europe/Berlin',
    isMobile: view.width < 700, hasTouch: view.width < 700
  });
  if (filled) await ctx.addInitScript(l => { try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(l)); } catch (e) {} }, LOCS);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(filled ? 9000 : 4500);
  const r = await page.evaluate(PROBE);
  r.filled = filled;
  r.key = view.key;
  if (r.farben && r.farben.length) r.farbhinweis = r.farben.length + ' unbekannte Farbformate';
  if (errs.length) r.jsFehler = errs.slice(0, 3);
  console.log(view.key + (filled ? ' gefüllt' : ' leer') + ' -> Dokument ' + r.dok_hoehe + 'px, horizontal ' + r.horizontaler_Scroll +
    ', Schrift <11px: ' + r.kleine_Schrift.length + ', Kontrast: ' + r.kontrast.length + ', abgeschnitten: ' + r.abgeschnitten.length +
    ', taps: ' + r.kleine_taps.length + ', Kollisionen: ' + r.kollisionen.length + (r.jsFehler ? ' JS-FEHLER' : ''));
  fs.writeFileSync(path.join(OUT, view.key + (filled ? '-voll' : '-leer') + '.json'), JSON.stringify(r, null, 1), 'utf8');
  await ctx.close();
  return r;
}

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const lines = [];
  for (const v of VIEWS) for (const f of [true, false]) lines.push(await shoot(v, f));
  async function shoot(v, f) { const s = await collect(v, f); return s; }
  async function collect(v, f) { const p = new Promise(res => res()); return p.then(() => run(browser, v, f)); }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify(lines, null, 1), 'utf8');
  console.log('GESCHRIEBEN audit.json');
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

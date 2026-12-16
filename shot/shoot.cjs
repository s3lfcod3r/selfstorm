// Temporer Screenshot-Helfer (wird NICHT committet): SelfStorm in 3 Groessen ablichten.
const path = require('path');
const os = require('os');
const { chromium, devices } = require('playwright');

const URL = process.argv[2] || 'https://wetter.selfcoder.de/';
const OUT = path.join(__dirname, 'img');
const exe = process.env.EXE;

const LOCS = [
  { name: 'Berlin', lat: 52.52, lon: 13.405, sub: 'Berlin, Deutschland' },
  { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'Hamburg, Deutschland' },
  { name: 'Oberstdorf', lat: 47.4, lon: 10.27, sub: 'Bayern, Deutschland' }
];

const VIEWS = [
  { key: 'desktop', width: 1440, height: 900, dsf: 1 },
  { key: 'tablet', width: 834, height: 1112, dsf: 1 },
  { key: 'mobile', width: 390, height: 844, dsf: 2 }
];

async function shoot(browser, view, filled) {
  const ctx = await browser.newContext({
    viewport: { width: view.width, height: view.height },
    deviceScaleFactor: view.dsf,
    isMobile: view.key === 'mobile',
    hasTouch: view.key === 'mobile',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin'
  });
  if (filled) {
    await ctx.addInitScript(loks => {
      try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(loks)); } catch (e) {}
    }, LOCS);
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  // warten bis die Karten da sind (oder Leerzustand), plus Karten-Kache
  await page.waitForTimeout(filled ? 9000 : 4000);
  const tag = filled ? 'voll' : 'leer';
  const base = `${view.key}-${tag}`;
  await page.screenshot({ path: path.join(OUT, base + '-fold.png') });
  await page.screenshot({ path: path.join(OUT, base + '-ganz.png'), fullPage: true });
  const info = await page.evaluate(() => {
    const t = s => { const e = document.querySelector(s); if (!e) return 'fehlt'; const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height) + (e.offsetParent === null ? ' (versteckt)' : ''); };
    const band = document.querySelector('#band');
    const cards = document.querySelectorAll('#list .card').length;
    const doc = document.documentElement;
    return {
      bandVersteckt: band ? band.hidden : 'kein #band',
      bandText: band ? band.innerText.replace(/\s+/g, ' ').trim().slice(0, 160) : '',
      karten: cards,
      updated: (document.querySelector('#updated') || {}).innerText || '',
      bandBox: t('#band'), karteBox: t('#dekarte'), sortBox: t('#sort'), searchBox: t('.search-row'),
      horizontalScroll: doc.scrollWidth > doc.clientWidth ? doc.scrollWidth + '>' + doc.clientWidth : 'nein',
      hoehe: doc.scrollHeight
    };
  });
  console.log(JSON.stringify({ shot: base, info, errors: errors.slice(0, 6) }));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const v of VIEWS) {
    await shoot(browser, v, false);
    await shoot(browser, v, true);
  }
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

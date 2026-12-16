// Zwei offene Fragen: (1) warum ist #examples anfangs hidden, (2) welcher Link ist 21px hoch?
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://127.0.0.1:8123/';
const exe = process.env.EXE;
(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'de-DE' });
  const page = await ctx.newPage();
  const fe = []; page.on('pageerror', e => fe.push('JS: ' + e.message));
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(4000);
  console.log('JS-Fehler:', fe.length ? fe : 'keine');
  console.log(await page.evaluate(() => {
    const e = document.getElementById('examples');
    return { vorhanden: !!e, hiddenAttribut: e ? e.getAttribute('hidden') : null, hiddenProperty: e ? e.hidden : null,
      kinder: e ? e.children.length : -1, display: e ? getComputedStyle(e).display : null,
      searchHtml: document.querySelector('.search').innerHTML.replace(/\s+/g, ' ').slice(0, 300) };
  }));
  console.log('duenne Links:');
  console.log(JSON.stringify(await page.evaluate(() => { document.querySelectorAll('.det-toggle').forEach(b => { if (b.getAttribute('aria-pressed') !== 'true') b.click(); });
    return new Promise(r => setTimeout(() => { const t = [];
      for (const a of document.querySelectorAll('body a')) { const b = a.getBoundingClientRect();
        if (b.height && b.height < 24) t.push({ text: a.textContent.trim().slice(0, 34), h: Math.round(b.height), w: Math.round(b.width),
          elter: a.parentElement.tagName.toLowerCase() + '.' + String(a.parentElement.className || '').split(' ')[0],
          inElsatz: !!a.closest('p') }); }
      r(t); }, 700)); }), null, 1));
  await ctx.close();
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

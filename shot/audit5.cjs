// Interaktion, 2. Versuch: richtig auf echte Treffer warten, Karte beobachten, Standort-Knopf sauber testen.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const URL = process.argv[2] || 'https://wetter.selfcoder.de/';
const exe = process.env.EXE;

const chipTexte = `(() => { const r = document.querySelector('#results');
  return { hoehe: Math.round(r.getBoundingClientRect().height),
    texte: [...r.querySelectorAll('.chip')].map(c => { const b = c.getBoundingClientRect();
      return c.innerText.replace(/\\s+/g,' ').trim().slice(0,40) + ' [' + Math.round(b.width) + 'x' + Math.round(b.height) + ']'; }),
    popup_ueberdeckt: (() => { const b = r.getBoundingClientRect();
      const unter = document.elementFromPoint(b.left + 20, b.bottom - 4);
      return unter ? unter.tagName.toLowerCase() + '.' + String(unter.className||'').split(' ')[0] : 'nichts'; })() }; })()`;

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const v of [{ k: 'handy', width: 390, height: 844 }, { k: 'desktop', width: 1440, height: 900 }]) {
    const rep = { k: v.k };

    // --- A) Standort-Knopf ohne Erlaubnis, auf frischer Seite
    {
      const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, locale: 'de-DE' });
      const page = await ctx.newPage();
      await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(4000);
      await page.click('#geo');
      await page.waitForTimeout(3000);
      rep.standort = await page.evaluate(() => ({ ergebnis: document.querySelector('#results').innerText.replace(/\s+/g, ' ').trim().slice(0, 120),
        hinweis: (document.querySelector('#hint') || {}).innerText || '' }));
      await ctx.close();
    }

    // --- B) Suche wie ein Mensch
    {
      const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, locale: 'de-DE' });
      const page = await ctx.newPage();
      await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(4000);
      await page.click('#q');
      await page.keyboard.type('Köln', { delay: 40 });
      await page.waitForTimeout(1500);
      rep.nach_tippen = await page.evaluate(chipTexte);
      const t0 = Date.now();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const c = document.querySelectorAll('#results .chip');
        return c.length && !/^Suche/.test(c[0].innerText.trim()); }, { timeout: 20000 }).catch(() => {});
      rep.treffer_nach_ms = Date.now() - t0;
      rep.treffer = await page.evaluate(chipTexte);
      await page.click('#results .chip');
      const spur = [];
      let fertig = null;
      for (let i = 0; i < 30; i++) {
        await page.waitForTimeout(400);
        const s = await page.evaluate(() => { const c = document.querySelector('#list .card');
          if (!c) return { karte: false, skelett: false, w: 0, text: 0 };
          return { karte: true, skelett: c.classList.contains('loading'), w: Math.round(c.getBoundingClientRect().width),
            text: (c.innerText || '').replace(/\s+/g, ' ').trim().length,
            wort: (c.querySelector('.status-word') || {}).textContent || null }; });
        spur.push((s.karte ? (s.skelett ? 'LADE' : 'FERTIG') : 'keine') + '/' + s.text + '/' + (s.wort || '-'));
        if (s.karte && !s.skelett && s.text > 150) { fertig = (i + 1) * 400; break; }
      }
      rep.karte = { fertig_nach_ms: fertig, spur: spur.filter((x, i) => i % 3 === 0 || i === spur.length - 1) };
      rep.erster_screen = await page.evaluate(() => { const out = [];
        for (const el of document.querySelectorAll('#list .card *')) {
          const has = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!has) continue;
          const b = el.getBoundingClientRect(); if (b.bottom > innerHeight || b.top < 0) continue;
          const cs = getComputedStyle(el);
          out.push(el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ')[0] + ' ' + parseFloat(cs.fontSize).toFixed(1) + 'px: ' + el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)); }
        return out; });
      fs.writeFileSync(path.join(__dirname, 'report', 'akt2-' + v.k + '.json'), JSON.stringify(rep, null, 1), 'utf8');
      console.log('### ' + v.k);
      console.log('  Standort ohne Erlaubnis -> Ergebnis: "' + rep.standort.ergebnis + '"');
      console.log('  Nach Tippen ohne Enter: Hoehe ' + rep.nach_tippen.hoehe + ', Chips ' + JSON.stringify(rep.nach_tippen.texte));
      console.log('  Echte Treffer nach ' + rep.treffer_nach_ms + 'ms: ' + JSON.stringify(rep.treffer.texte));
      console.log('  Popup liegt ueber: ' + rep.treffer.popup_ueberdeckt);
      console.log('  Karte fertig nach: ' + rep.karte.fertig_nach_ms + 'ms | Spur: ' + rep.karte.spur.join('  '));
      console.log('  Auf dem ersten Screen nach dem Hinzufuegen (' + rep.erster_screen.length + ' Texte):');
      for (const s of rep.erster_screen) console.log('     ' + s);
      await ctx.close();
    }
  }
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

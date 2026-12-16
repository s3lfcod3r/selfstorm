// Interaktion von Hand nachgestellt: Suche, Ergebnis-Chips, Karte laden, Standort-Knopf.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const URL = process.argv[2] || 'https://wetter.selfcoder.de/';
const exe = process.env.EXE;

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const v of [{ k: 'handy', width: 390, height: 844 }, { k: 'desktop', width: 1440, height: 900 }]) {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, locale: 'de-DE', permissions: [] });
    const page = await ctx.newPage();
    const rep = { k: v.k };
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4500);

    // Platz-Abschneide-Test
    rep.placeholder = await page.evaluate(() => { const i = document.querySelector('#q'); const cs = getComputedStyle(i);
      const c = document.createElement('canvas').getContext('2d'); c.font = cs.font;
      return { platz: i.placeholder, text_breite: Math.round(c.measureText(i.placeholder).width),
        input_breit: Math.round(i.clientWidth), passt: c.measureText(i.placeholder).width <= i.clientWidth - 4 }; });

    // Beispiel-Chips im Leerzustand
    rep.beispiele = await page.evaluate(() => [...document.querySelectorAll('#results .chip')].map(c => { const b = c.getBoundingClientRect();
      return { t: c.innerText.replace(/\s+/g, ' ').trim().slice(0, 34), w: Math.round(b.width), h: Math.round(b.height) }; }));

    // Tippen ohne Enter -> passiert nichts?
    await page.click('#q');
    await page.keyboard.type('Köln', { delay: 40 });
    await page.waitForTimeout(1800);
    rep.nach_tippen = await page.evaluate(() => { const r = document.querySelector('#results');
      return { hoehe: Math.round(r.getBoundingClientRect().height), texte: [...r.children].map(c => c.innerText.replace(/\s+/g, ' ').trim().slice(0, 40)) }; });

    // Enter
    const t0 = Date.now();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#results .chip', { timeout: 15000 }).catch(() => {});
    rep.treffer_nach_ms = Date.now() - t0;
    rep.treffer = await page.evaluate(() => [...document.querySelectorAll('#results .chip')].slice(0, 4).map(c => { const b = c.getBoundingClientRect();
      return { t: c.innerText.replace(/\s+/g, ' ').trim().slice(0, 44), w: Math.round(b.width), h: Math.round(b.height),
        x: Math.round(b.left), y: Math.round(b.top + scrollY) }; }));

    // ersten Treffer antippen und Laden der Karte beobachten
    await page.click('#results .chip');
    const st = [];
    for (let i = 0; i < 24; i++) {
      await page.waitForTimeout(500);
      const s = await page.evaluate(() => { const c = document.querySelector('#list .card');
        if (!c) return { karte: false };
        const w = c.querySelector('.status-word'); const l = c.classList.contains('loading');
        return { karte: true, ladeklasse: l, wort: w ? w.textContent.trim() : null,
          textlaenge: (c.innerText || '').replace(/\s+/g, ' ').trim().length,
          hoehe: Math.round(c.getBoundingClientRect().height), hoehe_ohne_skelett: c.offsetHeight }; });
      st.push(s);
      if (s.karte && !s.ladeklasse && s.textlaenge > 120) break;
    }
    rep.laden = { dauer_ms: st.length * 500, erster: st[0], letzte: st[st.length - 1],
      zwischen: st.filter((s, i) => i % 4 === 0).map(s => (s.karte ? (s.ladeklasse ? 'lade' : 'fertig') : 'keine') + ':' + s.textlaenge) };

    // Standort-Knopf ohne Erlaubnis
    await page.click('#geo');
    await page.waitForTimeout(2500);
    rep.standort_ohne_erlaubnis = await page.evaluate(() => { const r = document.querySelector('#results');
      return r ? r.innerText.replace(/\s+/g, ' ').trim().slice(0, 90) : 'kein Container'; });

    // Wie aussagekraeftig ist die fertige Karte auf dem ersten Screen?
    rep.erster_screen = await page.evaluate(() => { const out = [];
      for (const el of document.querySelectorAll('#list .card *')) {
        if (!el.childNodes.length) continue;
        const has = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!has) continue;
        const b = el.getBoundingClientRect(); if (b.bottom > innerHeight || b.top < 0) continue;
        out.push((el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ')[0]) + ': ' + el.textContent.trim().slice(0, 34)); }
      return out; });

    fs.writeFileSync(path.join(__dirname, 'report', 'akt-' + v.k + '.json'), JSON.stringify(rep, null, 1), 'utf8');
    console.log('### ' + v.k);
    console.log('  Placeholder: ' + rep.placeholder.text_breite + 'px in ' + rep.placeholder.input_breit + 'px -> ' + (rep.placeholder.passt ? 'passt' : 'ABGESCHNITTEN'));
    console.log('  Beispiel-Chips: ' + rep.beispiele.length + ' |groesster: ' + (rep.beispiele[0] ? rep.beispiele[0].w + 'x' + rep.beispiele[0].h : '-'));
    console.log('  Nach Tippen (ohne Enter): Höhe ' + rep.nach_tippen.hoehe + ', Texte ' + JSON.stringify(rep.nach_tippen.textes));
    console.log('  Treffer nach ' + rep.treffer_nach_ms + 'ms, Anzahl ' + rep.treffer.length + ', erste: ' + (rep.treffer[0] ? rep.treffer[0].t + ' (' + rep.treffer[0].w + 'x' + rep.treffer[0].h + ')' : 'keine'));
    console.log('  Karte fertig nach ~' + rep.laden.dauer_ms + 'ms | Zustand zuerst: ' + JSON.stringify(rep.laden.erster) + ' | zuletzt: ' + JSON.stringify(rep.laden.letzte));
    console.log('  Standort ohne Erlaubnis: ' + rep.standort_ohne_erlaubnis);
    console.log('  Im ersten Screen sichtbar: ' + rep.erster_screen.length + ' Texte');
    for (const s of rep.erster_screen) console.log('     ' + s);
    await ctx.close();
  }
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

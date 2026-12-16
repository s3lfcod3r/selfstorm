// Funktionale Kontrolle der 0.8.4-Teile im echten Browser: Band, Sortierung, Trend-Streifen, Flash, Fokus, Reduced-Motion.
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

const STAND = `(() => {
  const band = document.querySelector('#band');
  const lamp = band && band.querySelector('.band-lamp');
  const svg = document.querySelector('#list .trend-box svg');
  const rects = svg ? [...svg.querySelectorAll('rect')].map(r => ({ f: r.getAttribute('fill'), o: r.getAttribute('opacity'),
    h: Math.round(parseFloat(r.getAttribute('height') || 0)) })) : [];
  const lin = [...document.querySelectorAll('#list .tb-line')].map(e => { const cs = getComputedStyle(e); const b = e.getBoundingClientRect();
    return { top: cs.top, border: cs.borderTopStyle + ' ' + cs.borderTopWidth + ' ' + cs.borderTopColor, h: Math.round(b.height) }; });
  const thr = [...document.querySelectorAll('#list .tb-thr')].map(e => { const b = e.getBoundingClientRect();
    return { t: e.textContent.trim(), x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), sichtbar: b.height > 0 }; });
  return {
    band_versteckt: band ? band.hidden : 'kein Band',
    band_c: band ? band.style.getPropertyValue('--c') : null,
    band_hintergrund: band ? getComputedStyle(band).backgroundColor : null,
    lamp_farbe: lamp ? getComputedStyle(lamp).backgroundColor : null,
    lamp_leuchtet: lamp ? getComputedStyle(lamp).boxShadow.slice(0, 40) : null,
    band_kinder: band ? [...band.children].map(c => c.className + '=' + c.textContent.trim().slice(0, 26)) : [],
    streifen: rects, linien: lin, stufen_woerter: thr,
    karten_reihenfolge: [...document.querySelectorAll('#list .card')].map(c => c.id.replace('card-', '') + ':' + (c.querySelector('.status-word') || {}).textContent),
    sort_label: (document.querySelector('#sort') || {}).textContent,
    sort_gedrueckt: (document.querySelector('#sort') || {}).getAttribute('aria-pressed')
  };
})()`;

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const v of [{ k: 'desktop', width: 1440, height: 900 }, { k: 'handy', width: 390, height: 844 }]) {
    const rep = { k: v.k };
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, locale: 'de-DE' });
    await ctx.addInitScript(l => { try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(l)); } catch (e) {} }, LOCS);
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(9000);
    rep.zuvor = await page.evaluate(STAND);
    await page.click('#sort');
    await page.waitForTimeout(700);
    rep.nach_sortierung = await page.evaluate(STAND);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(9000);
    rep.nach_neuladen = await page.evaluate(STAND);
    // "zur Karte"-Knopf
    rep.sprung = await page.evaluate(() => { const g = document.querySelector('.band-go'); if (!g) return 'kein Knopf';
      g.click(); const f = document.querySelector('.card.flash');
      return { geklickt: true, zielkarte: f ? f.id : 'keine Karte mit .flash', oben_im_screen: f ? Math.round(f.getBoundingClientRect().top) : null }; });
    // Fokus-Ring per Tastatur
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    rep.fokus = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a);
      return { element: a.tagName.toLowerCase() + (a.id ? '#' + a.id : '.' + String(a.className || '').split(' ')[0]),
        outline: cs.outlineWidth + ' ' + cs.outlineStyle + ' ' + cs.outlineColor, offset: cs.outlineOffset }; });
    await ctx.close();

    // Reduced Motion
    const ctx2 = await browser.newContext({ viewport: { width: v.width, height: v.height }, reducedMotion: 'reduce', locale: 'de-DE' });
    await ctx2.addInitScript(l => { try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(l)); } catch (e) {} }, LOCS);
    const p2 = await ctx2.newPage();
    await p2.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await p2.waitForTimeout(6000);
    rep.reduced_motion = await p2.evaluate(() => { const c = document.querySelector('#list .card');
      return c ? getComputedStyle(c).transitionDuration : 'keine Karte'; });
    await ctx2.close();

    fs.writeFileSync(path.join(__dirname, 'report', 'funkt-' + v.k + '.json'), JSON.stringify(rep, null, 1), 'utf8');
    console.log('### ' + v.k);
    console.log('  Band: c=' + rep.zuvor.band_c + ' bg=' + rep.zuvor.band_hintergrund + ' lamp=' + rep.zuvor.lamp_farbe + ' kinder=' + JSON.stringify(rep.zuvor.band_kinder));
    console.log('  Streifen im Verlauf: ' + JSON.stringify(rep.zuvor.streifen));
    console.log('  Schwell-Linien: ' + JSON.stringify(rep.zuvor.linien));
    console.log('  Stufen-Woerter: ' + JSON.stringify(rep.zuvor.stufen_woerter));
    console.log('  Reihenfolge zuvor:      ' + JSON.stringify(rep.zuvor.karten_reihenfolge));
    console.log('  nach Klick (Label "' + rep.nach_sortierung.sort_label + '", gepresst=' + rep.nach_sortierung.sort_gedrueckt + '): ' + JSON.stringify(rep.nach_sortierung.karten_reihenfolge));
    console.log('  nach Neuladen:          ' + JSON.stringify(rep.nach_neuladen.karten_reihenfolge) + ' | Label "' + rep.nach_neuladen.sort_label + '"');
    console.log('  zur Karte: ' + JSON.stringify(rep.sprung));
    console.log('  Fokus nach 3x Tab: ' + JSON.stringify(rep.fokus));
    console.log('  Reduced-Motion Uebergang: ' + rep.reduced_motion);
    await ctx2.close().catch(() => {});
  }
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

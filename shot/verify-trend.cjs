// Prueft die Trend-Leiste (Tag 5-12) im echten Browser: gerendert, ohne
// Ampelfarbe, ohne Console-Fehler, und die Ampel bleibt bei 72 Stunden.
// Aufruf: node verify-trend.cjs <url>
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://127.0.0.1:8899/_localtest.html';
const out = [];
const meldung = (ok, name, dazu) => out.push((ok ? 'PASS  ' : 'FAIL  ') + name + (dazu ? '  | ' + dazu : ''));
const STUFEN = ['#f4c534', '#f5892f', '#e5484d', '#3fb56b'];
const rgbOf = h => { const x = h.replace('#',''); return [0,2,4].map(i=>parseInt(x.slice(i,i+2),16)).join(', '); };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.EXE || undefined, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  // Orte vor dem Skriptlauf in localStorage: so oeffnet die Seite einen echten
  // Ort, ohne dass dafuer index.html veraendert werden muss.
  await page.addInitScript(() => {
    try { localStorage.setItem('selfstorm.locations.v1',
      JSON.stringify([{ name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' }])); } catch (e) {}
  });
  const fehler = [], netz = [];
  page.on('console', m => { if (m.type() === 'error') fehler.push(m.text()); });
  page.on('pageerror', e => fehler.push('pageerror: ' + e.message));
  page.on('requestfailed', r => netz.push(r.url().slice(0, 80)));
  page.on('response', r => { if (r.status() >= 400) netz.push(r.status() + ' ' + r.url().slice(0, 80)); });

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('.card:not(.loading)', { timeout: 30000 });

  const s = await page.evaluate(() => {
    const sec = document.querySelector('.tr-sec');
    if (!sec) return { fehlt: true };
    // Die Ansicht ist umbaubar (fuenf Lesarten) - gezaehlt wird der Tag-Anker
    // data-tday, den jede Ansicht traegt, nicht eine bestimmte Diagrammklasse.
    const tage = [...sec.querySelectorAll('[data-tday]')];
    const band = sec.querySelector('.tr-band, .tr-grid, .tr-micro');
    const balken = tage.map(d => {
      const r = d.getBoundingClientRect();
      return { h: Math.round(r.height), hoehe: band ? Math.round(band.getBoundingClientRect().height) : 0,
        offen: !!d.querySelector('[data-offen]') || !!d.closest('[data-offen]') };
    });
    const farben = new Set();
    sec.querySelectorAll('*').forEach(e => {
      const cs = getComputedStyle(e);
      [cs.color, cs.backgroundColor, cs.borderTopColor].forEach(c => { if (c && c !== 'rgba(0, 0, 0, 0)') farben.add(c); });
    });
    const texte = sec.textContent.replace(/\s+/g, ' ').trim();
    // Ampelwoerter sind hier nur in der Verneinung erlaubt ("keine Warnung").
    // Als Statuswort duerfte keins stehen - der Rest der Seite nutzt dafuer
    // .status-word/.ol-word, und die stehen ausserhalb dieser Leiste.
    const naked = texte.replace(/keine Warnung/g, '');
    const ampelWoerter = ['Ruhig','Beobachten','Warnung','Unwetter'].filter(w => naked.includes(w));
    const stufenElemente = sec.querySelectorAll('.status-word, .ol-word, .lamp, .ol-lamp').length;
    const trendReq = performance.getEntriesByType('resource').map(e => e.name)
      .filter(u => /open-meteo\.com\/v1\/forecast/.test(u) && /forecast_days=12/.test(u));
    return {
      fehlt: false, tage: tage.length,
      ueber: balken.filter(b => b.h > b.hoehe + 1).length,
      offen: balken.filter(b => b.offen).length,
      farben: [...farben], ampelWoerter, stufenElemente, texte: texte.slice(0, 300),
      trendAnzahl: trendReq.length, trendUrl: (trendReq[0] || ''),
      olFenster: document.querySelectorAll('.ol-item').length,
      gear: !!document.querySelector('.card .trv-gear'),
      ansicht: sec.getAttribute('data-trv')
    };
  });

  if (s.fehlt) meldung(false, 'Trend-Leiste vorhanden', '.tr-sec fehlt im DOM');
  else {
    meldung(true, 'Trend-Leiste vorhanden');
    meldung(s.tage === 8, '8 Tage (Tag 5-12)', 'Tage: ' + s.tage);
    meldung(s.ueber === 0, 'Balken bleiben in der Flaeche', 'ueberlaufende: ' + s.ueber);
    meldung(s.gear, 'Ansichten-Umschalter (Zahnrad) in der Karte');
    meldung(s.ansicht === 'D', 'Standard-Ansicht ist D (Kalender-Matrix)', 'data-trv: ' + s.ansicht);
    meldung(s.ampelWoerter.length === 0, 'keine Ampelwoerter als Statuswort', s.ampelWoerter.join(',') || 'keine');
    meldung(s.stufenElemente === 0, 'keine Lampen-Stufen-Elemente in der Leiste', 'Anzahl: ' + s.stufenElemente);
    const verwa = s.farben.filter(f => STUFEN.some(h => f.includes(rgbOf(h))));
    meldung(verwa.length === 0, 'keine Stufenfarbe in der Leiste', verwa.slice(0,2).join(' / ') || 'neutral');
    meldung(/Mittelkurs, keine Warnung/.test(s.texte), 'Hinweis "Mittelkurs, keine Warnung" sichtbar');
    meldung(s.olFenster === 3, 'Ampel weiterhin 3 Tagesfenster', 'ol-item: ' + s.olFenster);
    meldung(s.trendAnzahl === 1, 'genau ein Trend-Abruf', 'Anzahl: ' + s.trendAnzahl);
    meldung(/daily=temperature/.test(s.trendUrl), 'Trend-Abruf ist daily-only');
    meldung(!/hourly=/.test(s.trendUrl), 'Trend-Abruf ohne hourly');
  }
  meldung(netz.length === 0, 'keine fehlgeschlagenen Netz Anfragen', netz.slice(0,2).join(' | ') || 'sauber');
  meldung(fehler.length === 0, 'keine Console Fehler', fehler.slice(0,2).join(' | ') || 'sauber');

  await page.screenshot({ path: __dirname + '/img/trend-1440.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const mobil = await page.evaluate(() => {
    const sec = document.querySelector('.tr-sec'); if (!sec) return { fehlt: true };
    const card = sec.closest('.card'), cs = getComputedStyle(card);
    const innen = card.getBoundingClientRect().right - parseFloat(cs.paddingRight || 0);
    let worst = 0;
    sec.querySelectorAll('*').forEach(e => { const d = e.getBoundingClientRect().right - innen; if (d > worst) worst = d; });
    return { fehlt: false, ueber: Math.round(worst) };
  });
  meldung(!mobil.fehlt && mobil.ueber <= 1, 'Handy 390px: kein Uberlauf', mobil.fehlt ? 'fehlt' : ('Uberlauf ' + mobil.ueber + 'px'));
  await page.screenshot({ path: __dirname + '/img/trend-390.png' });

  await browser.close();
  console.log(out.join('\n'));
  const fails = out.filter(l => l.startsWith('FAIL')).length;
  console.log(fails ? '\n' + fails + ' FEHLER' : '\nALLES OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('LAUF FEHLGESCHLAGEN:', e.message); process.exit(2); });

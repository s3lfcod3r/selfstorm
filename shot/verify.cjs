// Prueft die 0.8.5-Aenderungen im echten Layout. Aufruf: node verify.cjs <url>
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://127.0.0.1:8123/';
const exe = process.env.EXE;
const LOCS = [
  { name: 'Berlin', lat: 52.52, lon: 13.405, sub: 'Berlin, Deutschland' },
  { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'Hamburg, Deutschland' },
  { name: 'Oberstdorf', lat: 47.4, lon: 10.27, sub: 'Bayern, Deutschland' }
];
const out = [];
function meldung(ok, name, dazu) {
  out.push((ok ? 'PASS  ' : 'FAIL  ') + name + (dazu ? '  | ' + dazu : ''));
}

// Laengstes echtes Ampelwort einsetzen und messen, wie es die Seite wirklich
// zeigt (Gross-/Kleinschreibung macht CSS, nicht der Test).
const STRESS_OUTLOOK = `(() => {
  const messen = () => { let worst = 0, was = '';
    document.querySelectorAll('.ol-word').forEach(e => {
      const card = e.closest('.card'); const cs = getComputedStyle(card);
      const innen = card.getBoundingClientRect().right - parseFloat(cs.paddingRight || 0);
      const d = Math.round(e.getBoundingClientRect().right - innen);
      if (d > worst) { worst = d; was = e.textContent.trim(); } });
    return { ueber_px: worst, woerter: was }; };
  const echte = [...document.querySelectorAll('.ol-word')].map(e => e.textContent);
  document.querySelectorAll('.ol-word').forEach(e => { e.textContent = 'Beobachten'; });
  const real = messen();
  document.querySelectorAll('.ol-word').forEach(e => { e.textContent = 'Unwetter'; });
  const zweites = messen();
  echte.forEach((t, i) => { document.querySelectorAll('.ol-word')[i].textContent = t; });
  return { ueber_px: Math.max(real.ueber_px, zweites.ueber_px), woerter: 'Beobachten/Unwetter',
    einzeln: [real.ueber_px, zweites.ueber_px] };
})()`;

const THR_UEBERLAPP = `(() => {
  const t = [...document.querySelectorAll('.tb-thr')].filter(e => e.getBoundingClientRect().height > 0)
    .map(e => { const b = e.getBoundingClientRect(); return { t: e.textContent.trim(), l: b.left, r: b.right, o: b.top, u: b.bottom }; });
  let schlechteste = 0, paar = '';
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
    const x = Math.min(t[i].r, t[j].r) - Math.max(t[i].l, t[j].l);
    const y = Math.min(t[i].u, t[j].u) - Math.max(t[i].o, t[j].o);
    if (x > 0 && y > 0 && y > schlechteste) { schlechteste = y; paar = t[i].t + ' x ' + t[j].t; }
  }
  return { ueberlapp_px: Math.round(schlechteste), paar, anzahl: t.length };
})()`;

const KONTRAST = `(() => {
  const rgbOf = c => { c=(c||'').trim();
    let m=c.match(/^#([0-9a-f]{3,6})$/i); if(m){let h=m[1]; if(h.length===3)h=h.split('').map(x=>x+x).join('');
      return {r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16),a:1};}
    m=c.match(/^rgba?\\(([^)]+)\\)/i); if(m){const p=m[1].replace(/\\//g,' ').split(/[\\s,]+/).filter(x=>x!=='').map(parseFloat);
      return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
    m=c.match(/^color\\(\\s*[\\w-]+\\s+([^)]+)\\)/i); if(m){const p=m[1].replace(/\\//g,' ').split(/[\\s,]+/).filter(x=>x!=='').map(parseFloat);
      if(p.length<3||p.some(v=>isNaN(v))) return null; return {r:p[0]*255,g:p[1]*255,b:p[2]*255,a:p.length>3?p[3]:1};}
    return null; };
  const lum=(r,g,b)=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)};
  const blend=(f,b)=>({r:f.r*f.a+b.r*(1-f.a),g:f.g*f.a+b.g*(1-f.a),b:f.b*f.a+b.b*(1-f.a)});
  const bgOf=el=>{let n=el,s=[];while(n&&n.nodeType===1){
      // Der eigene Hintergrund zaehlt immer. Bei Vorfahren kleine Kleckse
      // (Lampen, Kurvenpunkte) ueberspringen: Text liegt absolut ueber ihnen,
      // ihr Fill ist nicht der Hintergrund, gegen den der Leser rechnet.
      const klein=!(n===el||n.getBoundingClientRect().width>=24&&n.getBoundingClientRect().height>=24);
      if(!klein){const c=rgbOf(getComputedStyle(n).backgroundColor);if(c&&c.a>0)s.push(c);}
      n=n.parentElement;}
    let o={r:13,g:17,b:23};for(let i=s.length-1;i>=0;i--)o=blend(s[i],o);return o;};
  const sel=el=>{let s=el.tagName.toLowerCase(); if(el.id)s+='#'+el.id; else if(typeof el.className==='string'&&el.className.trim())s+='.'+el.className.trim().split(/\\s+/)[0]; return s;};
  const poor=[], klein=[];
  for (const el of document.querySelectorAll('body *')) {
    const cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden') continue;
    const b=el.getBoundingClientRect(); if(!b.width||!b.height) continue;
    const t=[...el.childNodes].filter(n=>n.nodeType===3&&n.textContent.trim()).map(n=>n.textContent.trim()).join(' ');
    if (t) { const fg=rgbOf(cs.color), bg=bgOf(el); if(!fg) continue;
      const L1=lum(fg.r,fg.g,fg.b), L2=lum(bg.r,bg.g,bg.b);
      const ratio=(Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
      const fs=parseFloat(cs.fontSize), gross=(fs>=24||(fs>=18.66&&parseInt(cs.fontWeight)>=700));
      if (ratio < (gross?3:4.5)) poor.push(t.slice(0,26)+' '+fs.toFixed(1)+'px '+ratio.toFixed(2)+':1 ('+sel(el)+')');
      if (fs < 11) klein.push(t.slice(0,20)+' '+fs.toFixed(1)+'px'); }
    if (el.matches('a,button,input,summary,[role=button]') && !el.disabled) {
      // Ein Label, das die Eingabe umschliesst, ist mitklickbar - dann zaehlt sein Kasten.
      const klickbar = el.closest('label') || el; const kb = klickbar.getBoundingClientRect();
      if ((kb.height < 24 || kb.width < 24) && !el.closest('p')) klein.push('KLICKFLAECHE ' + Math.round(kb.width) + 'x' + Math.round(kb.height) + ' ' + sel(klickbar)); }
  }
  return { kontrast: [...new Set(poor)].slice(0,8), klein: [...new Set(klein)].slice(0,8),
    horizontal: document.documentElement.scrollWidth > document.documentElement.clientWidth };
})()`;

(async () => {
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});

  // ---------- 1) Seitenansicht mit drei Orten, zu und aufgeklappt ----------
  for (const v of [{ k: 'desktop 1440', width: 1440, height: 900 }, { k: 'tablet 834', width: 834, height: 1112 },
                   { k: 'handy 390', width: 390, height: 844 }, { k: 'handy 360', width: 360, height: 740 }]) {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, locale: 'de-DE' });
    await ctx.addInitScript(l => { try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(l)); } catch (e) {} }, LOCS);
    const page = await ctx.newPage();
    const fe = []; page.on('pageerror', e => fe.push(e.message));
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(9000);
    console.log('===== ' + v.k + ' =====');

    const k1 = await page.evaluate(STRESS_OUTLOOK);
    meldung(k1.ueber_px <= 0, 'Stufenwort bleibt in der Karte (' + v.k + ')', 'schlimmster Fall: ' + k1.woerter + ', ' + k1.ueber_px + 'px ueber Rand');

    const ph = await page.evaluate(() => { const i = document.querySelector('#q'); const c = document.createElement('canvas').getContext('2d');
      c.font = getComputedStyle(i).font; return { b: Math.round(c.measureText(i.placeholder).width), w: Math.round(i.clientWidth), p: i.placeholder }; });
    meldung(ph.b <= ph.w - 4, 'Placeholder passt ins Feld (' + v.k + ')', '"' + ph.p + '" ' + ph.b + 'px in ' + ph.w + 'px');

    const band = await page.evaluate(() => { const mid = document.querySelector('#mid'), band = document.querySelector('#band');
      const alt = band.cloneNode(true); alt.hidden = false;
      const m = alt.querySelector('.band-main');
      m.innerHTML = '<b>UNWETTER</b> in Sankt Augustin <span class="band-x">Schwere Gewitter, moeglicherweise Orkanboen</span><span class="band-sum">1 UNWETTER · 2 Warnung · 3 ruhig</span>';
      mid.insertBefore(alt, band.nextSibling);
      const h = Math.round(alt.getBoundingClientRect().height);
      const sum = alt.querySelector('.band-sum'); const sumH = sum && sum.offsetParent ? Math.round(sum.getBoundingClientRect().height) : 0;
      const x = alt.querySelector('.band-x'); const xs = x.getBoundingClientRect();
      const abgeschnitten = x.scrollWidth > Math.round(xs.width) + 1;
      alt.remove(); return { h, sumH, abgeschnitten }; });
    meldung(band.h <= 110 && band.sumH > 0, 'Band bleibt kompakt, Uebersicht bleibt da (' + v.k + ')', band.h + 'px hoch, Zusammenfassung ' + (band.sumH ? 'sichtbar' : 'FEHLT') + ', Ereignis ' + (band.abgeschnitten ? 'mit Ellipse' : 'ganz'));

    const tb = await page.evaluate(() => { const a = document.querySelector('.tb-actions'); const b = [...a.querySelectorAll('button')].map(x => Math.round(x.getBoundingClientRect().top));
      const h = Math.round(a.getBoundingClientRect().height);
      return { h, eineZeile: new Set(b).size === 1, text: [...a.querySelectorAll('button')].map(x => x.textContent.trim()).join(' | ') }; });
    meldung(tb.eineZeile, 'Beide Werkzeug-Knoepfe in einer Zeile (' + v.k + ')', tb.h + 'px hoch: ' + tb.text);

    const kb = await page.evaluate(KONTRAST);
    meldung(kb.kontrast.length === 0, 'Kontrast WCAG-ueall (' + v.k + ', zugeklappt)', kb.kontrast.join(' ; ') || 'keine Unterschriften');
    meldung(kb.klein.length === 0, 'Schrift und Klickflaechen (' + v.k + ', zugeklappt)', kb.klein.join(' ; ') || 'nichts unter 11px / 24px');
    meldung(!kb.horizontal, 'Kein horizontaler Scroll (' + v.k + ')');

    await page.evaluate(() => { document.querySelectorAll('.det-toggle').forEach(b => { if (b.getAttribute('aria-pressed') !== 'true') b.click(); }); });
    await page.waitForTimeout(800);
    const th = await page.evaluate(THR_UEBERLAPP);
    meldung(th.ueberlapp_px <= 0, 'Schwell-Woerter im Verlauf ueberdecken sich nicht (' + v.k + ')', th.anzahl + ' Labels, ' + th.ueberlapp_px + 'px ' + th.paar);
    const ka = await page.evaluate(KONTRAST);
    meldung(ka.kontrast.length === 0 && ka.klein.length === 0, 'Kontrast/Klickflaechen aufgeklappt (' + v.k + ')', (ka.kontrast.concat(ka.klein)).join(' ; ') || ' sauber');

    const kante = await page.evaluate(() => { const probe = ['lv-0','lv-2','lv-3','lv-4'];
      const weg = []; for (const kl of probe) { const d = document.createElement('div'); d.className = 'card ' + kl; document.body.appendChild(d);
        const cs = getComputedStyle(d, '::before'); if (cs.width !== '4px' || cs.backgroundColor === 'rgba(0, 0, 0, 0)') weg.push(kl + ':' + cs.width + '/' + cs.backgroundColor); d.remove(); }
      const echt = document.querySelector('#list .card'); const ec = getComputedStyle(echt, '::before');
      return { fehlt: weg, echteKarte: getComputedStyle(echt).className + ' ' + ec.width + ' ' + ec.backgroundColor }; });
    meldung(kante.fehlt.length === 0, 'Farbkante an jeder Karte (' + v.k + ')', kante.echteKarte);

    const mm = await page.evaluate(() => { const dk = document.querySelector('#dekarte'); const s = document.querySelector('.bbk-panel summary');
      if (s && !s.parentElement.open) s.click(); return null; });
    await page.waitForTimeout(600);
    const hh = await page.evaluate(() => ({ dk: Math.round(document.querySelector('#dekarte').getBoundingClientRect().height),
      list: (() => { const l = document.querySelector('.bbk-list'); return l ? Math.round(l.getBoundingClientRect().height) : 0; })(),
      dokument: document.documentElement.scrollHeight }));
    meldung(hh.list <= 250 || v.width > 560, 'BBK-Liste auf dem Handy kuerzer (' + v.k + ')', 'Liste ' + hh.list + 'px, Kartenabschnitt ' + hh.dk + 'px, Dokument ' + hh.dokument + 'px');
    meldung(fe.length === 0, 'Kein JavaScript-Fehler (' + v.k + ')', fe.join(' ; '));
    await ctx.close();
  }

  // ---------- 2) Suche: live, ohne Enter, Beispiele getrennt, DE zuerst ----------
  for (const v of [{ k: 'handy 390', width: 390, height: 844 }, { k: 'desktop 1440', width: 1440, height: 900 }]) {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, locale: 'de-DE' });
    const page = await ctx.newPage();
    const fe = []; page.on('pageerror', e => fe.push(e.message));
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4000);
    console.log('===== Suche ' + v.k + ' =====');
    const vorher = await page.evaluate(() => ({ beispiele: document.querySelectorAll('#examples .chip').length,
      treffer: document.querySelectorAll('#results .chip').length,
      beispieleSichtbar: !document.querySelector('#examples').hidden }));
    meldung(vorher.beispiele === 3 && vorher.treffer === 0 && vorher.beispieleSichtbar,
      'Beispiele und Treffer sind getrennte Behaelter', 'Beispiele ' + vorher.beispiele + ', Treffer ' + vorher.treffer);
    await page.click('#q');
    await page.keyboard.type('Köln', { delay: 35 });
    await page.waitForTimeout(1600);
    const nach = await page.evaluate(() => ({ treffer: [...document.querySelectorAll('#results .chip')].map(c => c.innerText.replace(/\s+/g, ' ').trim()),
      beispieleSichtbar: !document.querySelector('#examples').hidden }));
    meldung(nach.treffer.length > 1, 'Live-Suche ohne Enter (' + v.k + ')', nach.treffer.length + ' Treffer: ' + nach.treffer.slice(0, 3).join(' | '));
    meldung(!nach.beispieleSichtbar, 'Beispiele verschwinden beim Tippen', nach.beispieleSichtbar ? 'immer noch sichtbar' : 'ausgeblendet');
    meldung(nach.treffer.length > 0 && /DE$/.test(nach.treffer[0]), 'Deutschland steht bei den Treffern vorn', 'erster Treffer: ' + nach.treffer[0]);
    const leer = await page.evaluate(() => { const q = document.querySelector('#q'); q.value = ''; q.dispatchEvent(new Event('input')); return true; });
    await page.waitForTimeout(600);
    const zurueck = await page.evaluate(() => !document.querySelector('#examples').hidden);
    meldung(zurueck, 'Beispiele kommen zurueck, wenn das Feld leer ist');
    // Enter funktioniert weiter
    await page.click('#q'); await page.keyboard.type('20095', { delay: 30 }); await page.keyboard.press('Enter');
    await page.waitForTimeout(2500);
    const plz = await page.evaluate(() => [...document.querySelectorAll('#results .chip')].map(c => c.innerText.replace(/\s+/g, ' ').trim()).slice(0, 2));
    meldung(plz.length > 0 && /20095/.test(plz[0]), 'Postleitzahl + Enter funktioniert weiter', plz.join(' | '));
    await page.click('#results .chip'); await page.waitForTimeout(2500);
    const karte = await page.evaluate(() => { const c = document.querySelector('#list .card');
      return { da: !!c, wort: c ? (c.querySelector('.status-word') || {}).textContent : null, name: c ? (c.querySelector('.status-loc') || {}).textContent : null }; });
    meldung(karte.da && !!karte.wort, 'Ort wird zur Karte', karte.wort + ' / ' + karte.name);
    meldung(fe.length === 0, 'Kein JavaScript-Fehler bei der Suche', fe.join(' ; '));
    await ctx.close();
  }

  // ---------- 3) Sortierung und Band weiter in Ordnung ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'de-DE' });
    await ctx.addInitScript(l => { try { localStorage.setItem('selfstorm.locations.v1', JSON.stringify(l)); } catch (e) {} }, LOCS);
    const page = await ctx.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(9000);
    console.log('===== Sortierung und Band =====');
    const zu = await page.evaluate(() => [...document.querySelectorAll('#list .card')].map(c => c.id + ':' + c.querySelector('.status-word').textContent));
    await page.click('#sort'); await page.waitForTimeout(500);
    const na = await page.evaluate(() => ({ reihen: [...document.querySelectorAll('#list .card')].map(c => c.id + ':' + c.querySelector('.status-word').textContent),
      label: document.querySelector('#sort').textContent, aria: document.querySelector('#sort').getAttribute('aria-label'),
      gepresst: document.querySelector('#sort').getAttribute('aria-pressed') }));
    meldung(zu.join() !== na.reihen.join() && na.gepresst === 'true', 'Sortieren nach Warnstufe wirkt', na.reihen.map(x => x.split(':')[1]).join(' > '));
    meldung(na.label.length <= 20 && /Warnstufe/.test(na.aria), 'Kurzer Knopf, vollstaendiger Name', '"' + na.label + '" / aria-label "' + na.aria + '"');
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000);
    const persists = await page.evaluate(() => document.querySelector('#sort').getAttribute('aria-pressed'));
    meldung(persists === 'true', 'Sortierung bleibt nach Neuladen');
    const band = await page.evaluate(() => { const b = document.querySelector('#band');
      return { versteckt: b.hidden, c: b.style.getPropertyValue('--c'), text: b.innerText.replace(/\s+/g, ' ').trim().slice(0, 60),
        knopf: !!b.querySelector('.band-go') }; });
    meldung(!band.versteckt && !!band.c && band.knopf, 'Heute-Band unveraendert in Ordnung', band.c + ' | ' + band.text);
    await ctx.close();
  }

  fs.writeFileSync(path.join(__dirname, 'report', 'verifikation.txt'), out.join('\n'), 'utf8');
  console.log('\n' + out.join('\n'));
  const fehl = out.filter(x => x.startsWith('FAIL')).length;
  console.log('\n' + (out.length - fehl) + '/' + out.length + ' Pruefungen ok');
  await browser.close();
})().catch(e => { console.error('FEHLER: ' + e.message); process.exit(1); });

// node q2.cjs handy [zugeschlagen|aufgeklappt|suche]
const fs = require('fs');
const path = require('path');
const key = process.argv[2] || 'handy';
const which = process.argv[3] || 'aufgeklappt';
const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'report', key + '-tief.json'), 'utf8'));
const o = which === 'suche' ? d.suche : d[which];
if (which === 'suche') { console.log(JSON.stringify(d.suche, null, 1)); process.exit(0); }
console.log('### ' + key + ' / ' + which + ' / Viewport ' + o.viewport + ' / horizontaler Scroll: ' + o.horizontal);
console.log('Reihenfolge: ' + JSON.stringify(o.reihenfolge));
console.log('\nUeberlauf:');
for (const s of o.suender) console.log('  ' + s.karte + ' ' + s.el + ' ragt ' + s.rechts_ueber + 'px ueber die Karte (scrollW ' + s.sw + ' vs ' + s.cw + ', overflow-x ' + s.ow + ') "' + s.t + '"');
console.log('\nWerkzeugleiste: ' + JSON.stringify(o.toolbar));
console.log('\nBand mit langem Text: ' + JSON.stringify(o.bandTest));
console.log('\nTrend: ' + JSON.stringify(o.trend));
console.log('\nKarten-Texte (y x groesse gewicht farbe element text):');
for (const h of o.hier) console.log('  ' + String(h.y).padStart(5) + ' ' + String(h.x).padStart(4) + '  ' + h.fs.padStart(5) + 'px w' + h.fw.padStart(3) + '  ' + h.e.padEnd(22) + ' ' + h.t);
console.log('\nDeutschland-Karte: ' + JSON.stringify(o.karte));

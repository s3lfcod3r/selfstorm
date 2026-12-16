// Details aus report/audit.json. Aufruf: node q.cjs iphone-390
const fs = require('fs');
const path = require('path');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'report', 'audit.json'), 'utf8'));
const filter = process.argv[2];
for (const d of data) {
  if (filter && d.key !== filter) continue;
  console.log('=== ' + d.key + (d.filled ? ' GEFUELLT' : ' LEER') + ' === Viewport ' + d.viewport + ', Dokument ' + d.dok_hoehe + 'px');
  const lz = d.leerbereiche !== undefined ? d.leerbereiche : d.leerbereiche;
  console.log('Reihenfolge: ' + JSON.stringify(lz));
  console.log('Band: ' + JSON.stringify(d.band));
  console.log('Erste Karte: ' + JSON.stringify(d.karte));
  console.log('Kontrast unter WCAG:');
  for (const k of (d.kontrast || [])) console.log('  ' + k.c + ' (noetig ' + k.needed + ') ' + k.fs + 'px  "' + k.t + '"  ' + k.col + '  ' + k.sel.slice(-95));
  console.log('Abgeschnitten:');
  for (const k of (d.abgeschnitten || [])) console.log('  ' + k.what + ' ' + (k.sw || k.sh) + '>' + (k.cw || k.ch) + '  "' + k.t + '"  ' + k.sel.slice(-85));
  console.log('Kleine Klickflaechen:');
  for (const k of (d.kleine_taps || [])) console.log('  ' + k.w + 'x' + k.h + '  "' + k.t + '"  ' + k.sel.slice(-85));
  console.log('Kollisionen: ' + JSON.stringify(d.kollisionen));
  console.log('Unbekannte Farbformate: ' + JSON.stringify(d.farben));
  console.log('Im ersten Screen (y, hoehe):');
  for (const f of (d.oben_sichtbar || [])) console.log('  y=' + f.y + ' h=' + f.h + '  ' + f.sel + '  | ' + f.t);
  console.log('Schriftgroessen: ' + d.text_groessen);
  console.log('');
}

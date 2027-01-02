#!/usr/bin/env node
// Regression für das Heute-Band: ruhige Orte müssen im Text stehen.
// Die echte app.js wird vor den Events in einem VM-Kontext geladen; nur der
// Band und der Zustand werden gestubbt. Kein Browser und kein Netzwerk nötig.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const band = {
  hidden: true,
  innerHTML: '',
  style: { setProperty() { } },
  querySelector() { return null; }
};
const document = {
  querySelector(sel) { return sel === '#band' ? band : null; },
  querySelectorAll() { return []; },
  addEventListener() { }
};
const sandbox = {
  document,
  localStorage: { getItem() { return null; }, setItem() { } },
  console,
  navigator: {},
  addEventListener() { }
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const file of ['hazards.js', 'forecast.js', 'wxicons.js', 'trend.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });
}
let source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const marker = '  // ---------- Events ----------';
assert.ok(source.includes(marker), 'Test: Event-Grenze in app.js gefunden');
source = source.slice(0, source.indexOf(marker)) + `
  window.__test = {
    renderBand,
    setState(locs, peaks) {
      locations = locs;
      cardPeak.clear();
      for (const p of peaks) cardPeak.set(id(p.loc), p);
    }
  };
})();`;
vm.runInContext(source, sandbox, { filename: 'app.js' });
const api = sandbox.__test;

const hamburg = { name: 'Hamburg', lat: 53.55, lon: 9.99 };
const muenchen = { name: 'München', lat: 48.14, lon: 11.58 };
const peak = (loc, lvl) => ({ loc, lvl, cid: 'test', name: loc.name, label: '', time: null });
const text = () => band.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// Normalfall: ein ruhiger Ort muss ausdrücklich genannt werden.
api.setState([hamburg], [peak(hamburg, 0)]);
api.renderBand();
assert.equal(text(), 'Ruhig in Hamburg', 'ein ruhiger Ort steht im Heute-Band');
assert.ok(!text().includes('weitere Orte'), 'kein leerer Ortsname mit weiteren Orten');

// Auch Stufe 0 und Stufe 1 sind beide „Ruhig“ und müssen gemeinsam genannt werden.
api.setState([hamburg, muenchen], [peak(hamburg, 0), peak(muenchen, 1)]);
api.renderBand();
assert.equal(text(), 'Ruhig in Hamburg und München 2 ruhig', 'beide ruhigen Orte stehen im Heute-Band');
assert.ok(!text().includes('weitere Orte'), 'keine falschen weiteren Orte bei ruhigem Band');

// Normalfall mit Warnung bleibt unverändert: nur der warnende Ort steht vor „in“.
api.setState([hamburg, muenchen], [peak(hamburg, 2), peak(muenchen, 0)]);
api.renderBand();
assert.ok(text().includes('Beobachten in Hamburg'), 'Warnfall nennt den warnenden Ort');
assert.ok(text().includes('weitere Orte: München'), 'Warnfall nennt die übrigen Orte weiterhin');

console.log('PASS band');

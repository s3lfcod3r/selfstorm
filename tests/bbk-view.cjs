// Regression: Aktive Entwarnungen (Typ Cancel) müssen auch ohne Ortsauswahl
// („Ganz Deutschland“) vollständig in der BBK-Liste stehen und deutlich als
// Entwarnung beschriftet sein. Bei einer Ortsprüfung bleibt die räumliche
// Zuordnung über BbkGeo.contains bestehen.
// Läuft offline mit einem minimalen Fake-DOM; bbk-geo.js ist die echte Datei.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function makeHarness(raw = null) {
  const queries = {};
  const writes = [];
  function el(tag) {
    return {
      tagName: tag,
      children: [],
      className: '',
      textContent: '',
      value: '',
      checked: true,
      hidden: false,
      disabled: false,
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes.slice(); },
      querySelector(sel) {
        if (!queries[sel]) queries[sel] = el('stub');
        return queries[sel];
      },
      addEventListener() {},
    };
  }
  const root = el('div');
  const sandbox = {
    document: {
      getElementById: (id) => (id === 'dekarte' ? root : null),
      createElement: (tag) => el(tag),
    },
    window: { addEventListener() {} },
    localStorage: {
      getItem: () => raw,
      setItem: (...args) => { writes.push(args); },
    },
    navigator: {},
    console,
  };
  vm.createContext(sandbox);
  for (const file of ['bbk-geo.js', 'bbk-view.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });
  }
  return { queries, view: sandbox.window.BbkView, storage: sandbox.localStorage, writes };
}

const now = Date.now();
const iso = (t) => new Date(t).toISOString();
const polygon = { type: 'Polygon', coordinates: [[[8, 50], [9, 50], [9, 51], [8, 51], [8, 50]]] };
const warn = { id: 'warn-1', title: 'Warnung Testgebiet', type: 'Alert', start: iso(now - 60000), expires: iso(now + 3600000), geometryStatus: 'ready', geometries: [polygon] };
const cancel = { id: 'cancel-1', title: 'Entwarnung Testgebiet', type: 'Cancel', start: iso(now - 60000), expires: iso(now + 3600000), geometryStatus: 'ready', geometries: [polygon] };
const cancelNoGeom = { id: 'cancel-2', title: 'Entwarnung ohne Gebiet', type: 'Cancel', start: iso(now - 60000), expires: null, geometryStatus: 'error', geometries: [] };
const cancelExpired = { id: 'cancel-3', title: 'Alte Entwarnung', type: 'Cancel', start: iso(now - 7200000), expires: iso(now - 3600000), geometryStatus: 'ready', geometries: [polygon] };

const { queries, view } = makeHarness();
const results = queries['[data-results]'];
const message = queries['[data-message]'];
const count = queries['[data-bbk-count]'];
const titles = () => results.children.map((li) => li.children[0].textContent);
const texts = (li) => li.children.map((c) => c.textContent).join(' ');

// 1) Normale aktuelle Meldung ohne Ort, ohne Entwarnung.
view.update([warn], 'ready');
assert.deepEqual(titles(), ['Warnung Testgebiet']);
assert.equal(results.children[0].className, 'bbk-item');
assert.match(texts(results.children[0]), /BBK-Warngebiet · räumlich zugeordnet/);
assert.equal(count.textContent, '1 aktuelle Meldung');
assert.equal(message.textContent, 'Ganz Deutschland: 1 aktuelle BBK-Meldungen');

// 2) Aktive Entwarnungen ohne Ort: vollständig in der Liste, klar beschriftet.
view.update([warn, cancel, cancelNoGeom, cancelExpired], 'ready');
assert.deepEqual(titles(), ['Entwarnung Testgebiet', 'Entwarnung ohne Gebiet', 'Warnung Testgebiet']);
assert.equal(results.children[0].className, 'bbk-item bbk-cancel');
assert.match(texts(results.children[0]), /Entwarnung · bundesweite Übersicht/);
assert.match(texts(results.children[1]), /Entwarnung · bundesweite Übersicht/);
assert.ok(!titles().includes('Alte Entwarnung'), 'abgelaufene Entwarnung bleibt draußen');
assert.equal(message.textContent, 'Ganz Deutschland: 1 aktuelle BBK-Meldungen · 2 Entwarnungen');
assert.equal(count.textContent, '1 aktuelle Meldung');

// 3) Ort innerhalb der Warnfläche: räumliche Zuordnung bleibt bestehen.
view.pick(8.5, 50.5);
assert.deepEqual(titles(), ['Entwarnung Testgebiet', 'Warnung Testgebiet']);
assert.match(texts(results.children[0]), /Entwarnung für dieses Gebiet/);
assert.equal(message.textContent, 'Gewählter Kartenpunkt: 1 aktuelle BBK-Meldungen · 1 Entwarnung');

// 4) Ort außerhalb der Warnfläche: nichts zugeordnet, Hinweis bleibt.
view.pick(13, 52);
assert.deepEqual(titles(), []);
assert.equal(message.textContent, 'Gewählter Kartenpunkt: 0 aktuelle BBK-Meldungen Keine zugeordnete Meldung; Originalübersicht prüfen.');

// 5) Zurücksetzen auf „Ganz Deutschland“: Entwarnungen wieder vollständig.
queries['[data-reset]'].onclick();
assert.deepEqual(titles(), ['Entwarnung Testgebiet', 'Entwarnung ohne Gebiet', 'Warnung Testgebiet']);
assert.equal(message.textContent, 'Ganz Deutschland: 1 aktuelle BBK-Meldungen · 2 Entwarnungen');

// 6) Gespeicherte Bestandsdaten: numerische Strings und echte Zahlen werden
// in der Ortsauswahl angenommen und für BbkGeo in Zahlen umgewandelt. Der
// Speicher selbst bleibt unverändert; ungültige Einträge werden übersprungen.
{
  const rawPlaces = [
    { name: 'Köln (Bestand)', lat: '50.94', lon: '6.96' },
    { name: 'Köln (Zahl)', lat: 50.94, lon: 6.96 },
    { name: 'Leer', lat: '', lon: '' },
    { name: 'Kaputt ' + 'ä'.repeat(120), lat: 'bad', lon: 'bad' },
    { name: 'Fehlt', lat: 50.94 },
    null,
  ];
  const raw = JSON.stringify(rawPlaces);
  const h = makeHarness(raw);
  const places = h.queries['[data-place]'];
  const savedResults = h.queries['[data-results]'];
  const savedMessage = h.queries['[data-message]'];
  const savedTitles = () => savedResults.children.map((li) => li.children[0].textContent);

  assert.deepEqual(places.children.map((o) => o.textContent), [
    'Ganz Deutschland', 'Köln (Bestand)', 'Köln (Zahl)',
  ]);
  assert.equal(h.storage.getItem('selfstorm.locations.v1'), raw);
  assert.equal(h.writes.length, 0);

  const placePolygon = { type: 'Polygon', coordinates: [[[6, 50], [7, 50], [7, 51], [6, 51], [6, 50]]] };
  h.view.update([
    { ...warn, geometries: [placePolygon] },
    { ...cancel, geometries: [placePolygon] },
  ], 'ready');

  places.value = '0';
  places.onchange();
  assert.deepEqual(savedTitles(), ['Entwarnung Testgebiet', 'Warnung Testgebiet']);
  assert.equal(savedMessage.textContent, 'Köln (Bestand): 1 aktuelle BBK-Meldungen · 1 Entwarnung');

  places.value = '1';
  places.onchange();
  assert.deepEqual(savedTitles(), ['Entwarnung Testgebiet', 'Warnung Testgebiet']);
  assert.equal(savedMessage.textContent, 'Köln (Zahl): 1 aktuelle BBK-Meldungen · 1 Entwarnung');
  assert.equal(h.storage.getItem('selfstorm.locations.v1'), raw);
  assert.equal(h.writes.length, 0);
}

console.log('PASS bbk-view: Entwarnungen ohne Ort vollständig, mit Ort räumlich zugeordnet');
console.log('PASS bbk-view: gespeicherte String- und Zahlen-Koordinaten, Speicher unverändert');

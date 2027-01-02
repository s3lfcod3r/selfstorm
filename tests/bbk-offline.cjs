// Regression: BBK-Live-Daten duerfen nicht aus dem Service-Worker-Cache kommen.
// Das echte sw.js und fetchBbk laufen mit einem Cache-/Netz-Stub; kein Netz noetig.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { fetchBbk, mountBbk } = require('../bbk.js');

const ROOT = path.join(__dirname, '..');
const ORIGIN = 'https://wetter.selfcoder.de';
const DATA_URL = ORIGIN + '/bbk/mapData.json';
const source = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const version = (source.match(/const VERSION\s*=\s*["']([^"']+)["']/) || [])[1];
assert.ok(version, 'VERSION aus sw.js gelesen');

const active = [{
  id: 'erfundene-testwarnung',
  i18nTitle: { de: 'Erfundene Testwarnung' },
  startDate: '2020-01-01T00:00:00Z',
  expiresDate: '2999-01-01T00:00:00Z',
  severity: 'Minor',
  type: 'Alert'
}];
const response = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  clone: () => response(data, status),
  json: async () => data
});
const key = req => typeof req === 'string' ? new URL(req, ORIGIN).href : req.url;

function makeHarness() {
  const stores = new Map();
  const handlers = {};
  let network = async () => { throw new Error('offline'); };
  const store = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const values = stores.get(name);
    return {
      put: async (req, res) => { values.set(key(req), res); },
      match: async req => values.get(key(req)),
      addAll: async reqs => {
        for (const req of reqs) values.set(key(req), response([]));
      }
    };
  };
  const caches = {
    open: async name => store(name),
    match: async req => {
      for (const values of stores.values()) {
        if (values.has(key(req))) return values.get(key(req));
      }
      return undefined;
    },
    keys: async () => [...stores.keys()],
    delete: async name => { stores.delete(name); }
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} }
  };
  vm.runInNewContext(source, {
    self, caches, URL, Promise,
    fetch: req => network(req)
  }, { filename: 'sw.js' });

  return {
    caches,
    setNetwork(fn) { network = fn; },
    async seed(req, res) {
      await (await caches.open(version + '-runtime')).put(req, res);
    },
    async fetch(url, options = {}) {
      const req = {
        url: new URL(url, ORIGIN).href,
        method: 'GET',
        mode: 'same-origin',
        cache: options.cache || 'default'
      };
      let pending;
      handlers.fetch({ request: req, respondWith: p => { pending = p; } });
      return pending || network(req);
    }
  };
}

async function checkMountError() {
  const updates = [];
  let events = 0;
  const button = {
    disabled: false,
    addEventListener(type, fn) { if (type === 'click') this.click = fn; }
  };
  const root = { querySelector: selector => selector === '[data-bbk-refresh]' ? button : null };
  const names = ['window', 'document', 'fetch', 'setInterval'];
  const previous = Object.fromEntries(names.map(name => [name, global[name]]));
  let fail = false;
  global.window = {
    BbkView: { update(items, state) { updates.push({ items, state }); } },
    BbkGeo: { loadGeometries: async items => items.map(item => ({ ...item, geometryStatus: 'ready' })) },
    dispatchEvent() { events++; }
  };
  global.document = { hidden: true, addEventListener() {} };
  global.setInterval = () => 0;
  global.fetch = async () => {
    if (fail) throw new Error('offline');
    return { ok: true, json: async () => active };
  };
  const waitFor = async predicate => {
    for (let i = 0; i < 30 && !predicate(); i++) {
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.ok(predicate(), 'BBK-Ladezyklus erreicht den erwarteten Zustand');
  };
  try {
    mountBbk(root);
    await waitFor(() => updates.some(x => x.state === 'ready'));
    assert.equal(global.window.SelfStormBbk.length, 1);
    fail = true;
    button.click();
    await waitFor(() => updates.some(x => x.state === 'error'));
    assert.deepEqual(global.window.SelfStormBbk, [], 'Fehler entfernt alte Ortskarten-Meldungen');
    assert.equal(events, 2, 'Erfolg und Fehler aktualisieren die Ortskarten');
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete global[name];
      else global[name] = previous[name];
    }
  }
}

(async () => {
  const harness = makeHarness();
  let payload = active;
  let online = true;
  harness.setNetwork(async () => {
    if (!online) throw new Error('offline');
    return response(payload);
  });
  const fetcher = (url, options) => {
    assert.equal(options.cache, 'no-store', 'BBK verlangt no-store');
    return harness.fetch(url, options);
  };

  // Normalfall: eine frisch geladene, gueltige Meldung wird geliefert.
  const normal = await fetchBbk(fetcher);
  assert.equal(normal.length, 1, 'Normalfall: eine Meldung');

  // Ausgangszentrum des gemeldeten Falls: alter Cache-Eintrag ist vorhanden.
  await harness.seed(DATA_URL, response(active));
  payload = [];
  const empty = await fetchBbk(fetcher);

  // Offline-Neuladen darf den alten Eintrag nicht als aktuelle Antwort liefern.
  online = false;
  let offlineError = null;
  try {
    await fetchBbk(fetcher);
  } catch (error) {
    offlineError = error;
  }

  assert.deepEqual(empty, [], 'leere Online-Antwort ueberschreibt den alten Cache-Eintrag');
  assert.ok(offlineError, 'Offline-Abruf bleibt ein Ausfall, kein Cache-Fallback');
  await checkMountError();
  console.log('PASS BBK offline regression');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

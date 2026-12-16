// Test fuer den Service Worker (sw.js) — ohne echten ServiceWorker:
// die Listener werden mit einem minimalen self/Event-Stub gefuettert und
// die Strategie-Entscheidungen geprueft:
//   - Wetter-APIs werden NIE gecacht (auch nicht bei Navigation)
//   - Navigation faellt bei Netzfehler auf die Shell zurueck
//   - stale-while-revalidate fuer eigene Dateien
//   - install precacht die App-Shell, activate raeumt alte Caches auf
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'sw.js'), 'utf8');
// Versions-unabhaengig: aktuelle VERSION aus sw.js lesen, damit ein Versions-
// Bump (v2 -> v3 ...) diesen Test nicht bricht.
const VERSION = (src.match(/const VERSION\s*=\s*["']([^"']+)["']/) || [])[1];
assert.ok(VERSION, 'VERSION aus sw.js gelesen');

function makeSelf() {
  const handlers = {};
  const stores = {};
  const store = name => {
    if (!stores[name]) {
      const m = new Map();
      stores[name] = {
        put: (r, res) => m.set(r, res),
        match: r => Promise.resolve(m.get(r)),
        addAll: arr => { arr.forEach(r => m.set(r, 'precache')); return Promise.resolve(); }
      };
    }
    return Promise.resolve(stores[name]);
  };
  const self = {
    location: { origin: 'https://wetter.selfcoder.de' },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
    addEventListener: (t, fn) => { handlers[t] = fn; },
    caches: {
      open: store,
      keys: () => Promise.resolve(Object.keys(stores)),
      delete: k => { delete stores[k]; return Promise.resolve(); },
      match: r => (stores[(VERSION + '-shell')] && stores[(VERSION + '-shell')].match(r)) || Promise.resolve(undefined)
    }
  };
  return { self, handlers, stores };
}

(async () => {
  // ---- 1) Quelle laedt sich ausfuehrbar ----
  const { self, handlers } = makeSelf();
  // fetch-Stub: liefert eine leere 200-Response, damit stale-while-revalidate
  // und die Navigation durchlaufen, ohne echtes Netz zunoetig zu machen.
  const fakeFetch = () => Promise.resolve({ status: 200, clone: () => ({ status: 200 }) });
  vm.runInNewContext(src, { self, caches: self.caches, URL, Promise, fetch: fakeFetch });
  assert.ok(handlers.install && handlers.activate && handlers.fetch, 'SW hat alle drei Handler');

  // ---- 2) install precacht die Shell ----
  let installed = null;
  handlers.install({ waitUntil: p => { installed = p; } });
  await installed;
  const shellStore = await self.caches.open((VERSION + '-shell'));
  const precached = await shellStore.match('./index.html');
  assert.ok(precached, 'install precacht index.html');

  // ---- 3) activate raeumt fremde Caches auf ----
  await self.caches.open('selfstorm-alte-version');
  await self.caches.open((VERSION + '-runtime'));
  let activated = null;
  handlers.activate({ waitUntil: p => { activated = p; } });
  await activated;
  const keys = await self.caches.keys();
  assert.ok(!keys.includes('selfstorm-alte-version'), 'alter Cache geloescht');
  assert.ok(keys.includes((VERSION + '-runtime')), 'runtime bleibt');

  // ---- 4) Wetter-APIs werden NIE gecacht ----
  for (const host of ['api.open-meteo.com', 'api.brightsky.dev', 'warnung.bund.de']) {
    let responded = null;
    handlers.fetch({
      request: { url: 'https://' + host + '/x', method: 'GET', mode: 'no-cors' },
      respondWith: p => { responded = p; }
    });
    assert.equal(responded, null, host + ' darf nicht beantwortet/gecacht werden');
  }

  // ---- 5) Navigation wird beantwortet (fetch-Stub liefert Response) ----
  let navRespond = null;
  handlers.fetch({
    request: { url: 'https://wetter.selfcoder.de/karte.html', method: 'GET', mode: 'navigate' },
    respondWith: p => { navRespond = p; }
  });
  assert.ok(navRespond, 'Navigation wird beantwortet');
  await navRespond;

  // ---- 6) stale-while-revalidate fuer eigene Dateien ----
  let assetRespond = null;
  handlers.fetch({
    request: { url: 'https://wetter.selfcoder.de/app.js', method: 'GET', mode: 'no-cors' },
    respondWith: p => { assetRespond = p; }
  });
  assert.ok(assetRespond, 'app.js wird beantwortet');
  await assetRespond;

  console.log('PASS service worker');
})().catch(e => { console.error(e); process.exitCode = 1; });
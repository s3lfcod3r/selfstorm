#!/usr/bin/env node
// Regressionstest fuer gespeicherte Ortskoordinaten in app.js.
//
// Gemeldeter Fehler: ein ungueltiger gespeicherter Ort (lat:"bad") liess beim
// Laden den pageerror "l.lat.toFixed is not a function" ausloesen — render()
// brach ab und die Orts-Karten blieben nach einem Reload ohne Funktion.
//
// Der Test fuehrt das ECHTE app.js in einem vm-Kontext mit minimalem
// DOM-/localStorage-Stub aus (Muster wie tests/sw.test.cjs): kein Browser,
// kein Netz. Die UMD-Rechen-Kerne (hazards, forecast, wxicons, trend) werden
// wirklich mitgeladen; bbk wird gestubbt, weil bbk.js sich sonst selbst
// mountet. fetch scheitert absichtlich — die Karten landen im Ausfall-Zustand,
// der mit dem Laden der Seite nichts zu tun hat.
//
// Geprueft:
//   1. Regression (genau der gemeldete Fall): Speicher mit lat:"bad" plus
//      gueltigem Ort -> kein Absturz, ungueltiger Eintrag wird entfernt und
//      der Speicher bereinigt, der gueltige Ort wird gerendert.
//   2. Nur gueltige Orte -> Speicher unveraendert, Karten da, Entfernen per
//      Knopf funktioniert und schreibt den Speicher neu.
//   3. Nur ungueltige Eintraege -> Seite ladbar im Leerzustand, Speicher "[]".
//   4. Numerische String-Koordinaten ("53.55") sind gueltige Bestandsdaten
//      (id() akzeptierte sie schon immer ueber Number()): sie werden beim
//      Laden NICHT still geloescht und der Speicher nicht bereinigt. Nur
//      wirklich ungueltige Eintraege (fehlende lon, null, Text,
//      Nicht-Objekt-Eintraege) werden entfernt.
//   5. Kein Array und kaputtes JSON im Speicher -> Seite ladbar im Leerzustand.
//   6. Strikte Koordinaten: null, "", fehlende Werte und Text werden beim
//      Laden entfernt; neue Suche/Geolocation (echte Zahlen) bleibt gleich —
//      addLocation lehnt String-Koordinaten weiterhin ab.
//
// APP_JS kann auf eine andere app.js zeigen, damit der Regressionstest am
// alten Stand nachweisbar mit genau diesem Fall fehlschlaegt.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const APP_JS = process.env.APP_JS || path.join(ROOT, 'app.js');
const KEY = 'selfstorm.locations.v1';

// ---------- minimaler DOM-Stub ----------
function makeElement(tag, registry) {
  return {
    tagName: tag.toUpperCase(),
    children: [],
    dataset: {},
    style: { setProperty() { } },
    hidden: false,
    disabled: false,
    value: '',
    parent: null,
    onclick: null,
    _innerHTML: '',
    _textContent: '',
    _id: '',
    _className: '',
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); },
      toggle(c) { if (this._set.has(c)) { this._set.delete(c); return false; } this._set.add(c); return true; }
    },
    set id(v) { this._id = v; if (registry) registry[v] = this; },
    get id() { return this._id; },
    set className(v) { this._className = v; },
    get className() { return this._className; },
    set innerHTML(v) { this._innerHTML = String(v); },
    get innerHTML() { return this._innerHTML; },
    set textContent(v) { this._textContent = String(v); },
    get textContent() { return this._textContent; },
    appendChild(c) {
      // DOM-Semantik: ein bereits angehaengter Knoten wird versetzt, nicht dupliziert
      // (applySort() haengt die Karten in neuer Reihenfolge erneut an).
      if (c.parent) c.parent.children = c.parent.children.filter(x => x !== c);
      c.parent = this;
      this.children.push(c);
      return c;
    },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); },
    querySelector(sel) {
      // Der Entfernen-Knopf wird vom Code per [data-x] angespricht. ihn
      // liefert, damit der Test das Entfernen wirklich ausloesen kann.
      if (sel === '[data-x]') {
        if (!this._removeBtn) this._removeBtn = makeElement('button', registry);
        return this._removeBtn;
      }
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener() { },
    setAttribute() { },
    getAttribute() { return null; },
    insertAdjacentElement() { },
    scrollIntoView() { },
    focus() { },
    getContext() {
      return { beginPath() { }, arc() { }, fill() { }, fillText() { } };
    },
    toDataURL() { return 'data:image/png;base64,'; }
  };
}

function makeDocument(registry) {
  const bySelector = {};
  // Die Elemente, die app.js beim Start fest einfaengt.
  for (const sel of ['#q', '#results', '#examples', '#list', '#emptyState',
    '#toolbar', '#updated', '#mid', '#add', '#refresh', '#sort', '#geo', '#hint']) {
    bySelector[sel] = makeElement('div', registry);
  }
  const document = {
    hidden: false,
    title: '',
    head: makeElement('head', registry),
    querySelector(sel) { return bySelector[sel] || null; },
    querySelectorAll() { return []; },
    getElementById(id) { return registry[id] || null; },
    createElement(tag) { return makeElement(tag, registry); },
    addEventListener() { }
  };
  return { document, bySelector };
}

function makeStorage(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    _map: m
  };
}

// Startet app.js mit dem gegebenen localStorage-Inhalt. Wirft der Start
// (wie vor dem Fix bei lat:"bad"), geht der Fehler an den Aufrufer — genau
// das ist der Regressionstern.
function boot(seed) {
  const registry = {};
  const { document, bySelector } = makeDocument(registry);
  const storage = makeStorage(seed);
  const errors = [];
  const sandbox = {
    document,
    localStorage: storage,
    navigator: {},                       // keine Geolocation
    console: { log() { }, warn() { }, error(...a) { errors.push(a.map(String).join(' ')); } },
    fetch: () => Promise.reject(new Error('Netz im Test aus')),
    AbortSignal: { timeout: () => ({}), any: a => a[0] },
    AbortController,
    setInterval: () => 1,
    clearInterval() { },
    setTimeout: () => 1,
    clearTimeout() { },
    dispatchEvent() { },
    addEventListener() { },
    Event: class { constructor(type) { this.type = type; } },
    URLSearchParams,
    SelfStormBbk: [],                    // bbk.js mountet sich sonst selbst
    BbkGeo: { matches: () => [], contains: () => false }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  for (const f of ['hazards.js', 'forecast.js', 'wxicons.js', 'trend.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  vm.runInContext(fs.readFileSync(APP_JS, 'utf8'), sandbox, { filename: 'app.js' });
  return { storage, bySelector, errors, sandbox };
}

// Laesst die abgebrochenen Abrufe (fetch scheitert absichtlich) auslaufen,
// damit die Karten ihren Ausfall-Zustand erreicht haben.
async function drain() {
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
}

// Fuegt einen Treffer ueber denselben Suche- und Klickweg hinzu wie im Browser.
async function addThroughSearch(ctx, h) {
  ctx.sandbox.fetch = async url => {
    if (String(url).includes('geocoding-api.open-meteo.com')) {
      return { ok: true, json: async () => ({ results: [{
        name: h.name,
        latitude: h.lat,
        longitude: h.lon,
        admin1: 'HH',
        country_code: 'DE'
      }] }) };
    }
    throw new Error('Netz im Test aus');
  };
  ctx.bySelector['#q'].value = 'Test';
  await ctx.bySelector['#add'].onclick();
  const treffer = ctx.bySelector['#results'].children;
  assert.equal(treffer.length, 1, 'genau ein Suchtreffer');
  treffer[0].onclick();
  await drain();
}

const stored = storage => JSON.parse(storage.getItem(KEY));
const noCrashErrors = errors =>
  assert.ok(!errors.some(t => /toFixed|is not a function/.test(t)),
    'kein TypeError wie "l.lat.toFixed is not a function": ' + errors.join(' | '));

(async () => {
  // ---- 1) Regression: genau der gemeldete Fall ----
  // Ungueltiger Ort (lat:"bad") plus ein gueltiger Ort im Speicher.
  {
    const { storage, bySelector, errors } = boot({
      [KEY]: JSON.stringify([
        { name: 'Kaputt', lat: 'bad', lon: 'bad' },
        { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' }
      ])
    });
    await drain();
    // Ungueltiger Eintrag entfernt, Speicher bereinigt, gueltiger Ort bleibt.
    assert.deepEqual(stored(storage), [{ name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' }],
      'ungueltiger Eintrag entfernt, gueltiger bleibt im Speicher');
    const karte = bySelector['#list'].children;
    assert.equal(karte.length, 1, 'genau eine Orts-Karte gerendert');
    assert.equal(karte[0].dataset.key, '53.550,9.990', 'Karte des gueltigen Orts');
    noCrashErrors(errors);
    console.log('PASS  Regression: lat:"bad" stuerzt nicht ab, Eintrag wird entfernt, gueltiger Ort bleibt');
  }

  // ---- 2) Nur gueltige Orte: unveraendert, Entfernen per Knopf ----
  {
    const original = [
      { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' },
      { name: 'München', lat: 48.14, lon: 11.58, sub: 'BY, DE' }
    ];
    const { storage, bySelector, errors } = boot({ [KEY]: JSON.stringify(original) });
    await drain();
    assert.deepEqual(stored(storage), original, 'gueltige Orte bleiben unveraendert im Speicher');
    const list = bySelector['#list'];
    assert.equal(list.children.length, 2, 'zwei Orts-Karten gerendert');
    noCrashErrors(errors);

    // Entfernen: der Knopf der Hamburger Karte wird geklickt (onclick wurde
    // vom echten app.js an den Stub-Knopf haengengelassen).
    const hh = list.children.find(el => el.dataset.key === '53.550,9.990');
    assert.ok(hh && typeof hh._removeBtn.onclick === 'function', 'Entfernen-Knopf ist verdrahtet');
    hh._removeBtn.onclick();
    assert.deepEqual(stored(storage), [original[1]], 'Entfernen schreibt den Speicher neu');
    assert.equal(list.children.length, 1, 'Karte wurde entfernt');
    assert.equal(list.children[0].dataset.key, '48.140,11.580', 'München bleibt');
    noCrashErrors(errors);
    console.log('PASS  Gueltige Orte: unveraendert, Entfernen per Knopf funktioniert');
  }

  // ---- 3) Nur ungueltige Eintraege: Leerzustand statt Blockade ----
  {
    const { storage, bySelector, errors } = boot({
      [KEY]: JSON.stringify([
        { name: 'Kaputt', lat: 'bad', lon: 'bad' },
        { name: 'Auch kaputt', lat: null, lon: 5 }
      ])
    });
    await drain();
    assert.deepEqual(stored(storage), [], 'Speicher auf [] bereinigt');
    assert.equal(bySelector['#list'].children.length, 0, 'keine Karte');
    assert.equal(bySelector['#emptyState'].hidden, false, 'Leerzustand wird gezeigt (Seite ladbar)');
    noCrashErrors(errors);
    console.log('PASS  Nur ungueltige Eintraege: Seite ladbar im Leerzustand, Speicher bereinigt');
  }

  // ---- 4) Numerische String-Koordinaten sind gueltige Bestandsdaten ----
  // id() akzeptierte "53.55" schon immer ueber Number(); beim Laden duerfen
  // solche Eintraege nicht still geloescht und der Speicher nicht bereinigt
  // werden. Entfernt werden nur wirklich ungueltige Eintraege.
  {
    const stringOrt = { name: 'String-Zahl', lat: '48.14', lon: '11.58' };
    const koeln = { name: 'Köln', lat: 50.94, lon: 6.96, sub: 'NRW, DE' };
    const { storage, bySelector, errors } = boot({
      [KEY]: JSON.stringify([
        stringOrt,
        { name: 'Ohne lon', lat: 50.94 },   // wirklich ungueltig: lon fehlt
        null,
        'abc',
        koeln
      ])
    });
    await drain();
    assert.deepEqual(stored(storage), [stringOrt, koeln],
      'String-Ort und gueltiger Ort bleiben; nur kaputte Eintraege werden entfernt');
    assert.equal(typeof stored(storage)[0].lat, 'string', 'Speicher enthaelt den String unveraendert');
    const karte = bySelector['#list'].children;
    assert.equal(karte.length, 2, 'zwei Orts-Karten gerendert');
    assert.ok(karte.some(el => el.dataset.key === '48.140,11.580'), 'String-Ort hat den Number-Schluessel');
    assert.ok(karte.some(el => el.dataset.key === '50.940,6.960'), 'Koeln-Karte da');
    noCrashErrors(errors);
    console.log('PASS  String-Koordinaten bleiben Bestandsdaten; nur wirklich ungueltige Eintraege werden entfernt');
  }

  // ---- 4b) String-Ort plus kaputter Eintrag: Bereinigung entfernt nur das Kaputte ----
  {
    const stringOrt = { name: 'String-Zahl', lat: '48.14', lon: '11.58' };
    const { storage, bySelector, errors } = boot({
      [KEY]: JSON.stringify([
        stringOrt,
        { name: 'Kaputt', lat: 'bad', lon: 'bad' }
      ])
    });
    await drain();
    assert.deepEqual(stored(storage), [stringOrt], 'nur der kaputte Eintrag wird entfernt');
    assert.equal(typeof stored(storage)[0].lat, 'string', 'String-Ort bleibt im Speicher unveraendert');
    assert.equal(bySelector['#list'].children.length, 1, 'String-Ort wird gerendert');
    noCrashErrors(errors);
    console.log('PASS  Bereinigung entfernt nur wirklich ungueltige Eintraege, String-Ort bleibt unveraendert');
  }

  // ---- 5) Kein Array und kaputtes JSON im Speicher ----
  for (const roh of ['"nur ein string"', '{kaputt json']) {
    const { bySelector, errors } = boot({ [KEY]: roh });
    await drain();
    assert.equal(bySelector['#emptyState'].hidden, false, 'Leerzustand bei: ' + roh);
    noCrashErrors(errors);
  }
  console.log('PASS  Kein Array / kaputtes JSON im Speicher: Seite ladbar im Leerzustand');

  // ---- 6) Strikte Koordinaten beim Laden und beim Hinzufuegen ----
  const ungueltig = [
    { name: 'null/null', lat: null, lon: null },
    { name: 'leer/leer', lat: '', lon: '' },
    { name: 'null lat', lat: null, lon: 9.99 },
    { name: 'null lon', lat: 53.55, lon: null },
    { name: 'leer lat', lat: '', lon: 9.99 },
    { name: 'leer lon', lat: 53.55, lon: '' },
    { name: 'fehlende Werte' },
    { name: 'Text', lat: 'bad', lon: 'bad' }
  ];
  const hamburg = { name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' };
  // Numerischer String: gueltige Bestandsdaten beim Laden, aber neue Eintraege
  // (Suche/Geolocation) liefern echte Zahlen — addLocation lehnt Strings ab.
  const stringZahl = { name: 'String-Zahl', lat: '48.14', lon: '11.58' };

  {
    const { storage, bySelector, errors } = boot({
      [KEY]: JSON.stringify([...ungueltig, hamburg])
    });
    await drain();
    assert.deepEqual(stored(storage), [hamburg], 'load entfernt alle ungueltigen Koordinaten');
    assert.equal(bySelector['#list'].children.length, 1, 'nur Hamburg wird gerendert');
    assert.equal(bySelector['#list'].children[0].dataset.key, '53.550,9.990');
    noCrashErrors(errors);
    console.log('PASS  Laden: null, "", fehlende Werte und Text werden entfernt; Hamburg bleibt');
  }

  {
    // String-Ort neben wirklich ungueltigen Eintraegen: nur das Kaputte wird
    // entfernt, der String-Ort bleibt im Speicher unveraendert stehen.
    const { storage, bySelector, errors } = boot({
      [KEY]: JSON.stringify([...ungueltig, stringZahl, hamburg])
    });
    await drain();
    assert.deepEqual(stored(storage), [stringZahl, hamburg],
      'nur wirklich ungueltige Eintraege werden entfernt');
    assert.equal(typeof stored(storage)[0].lat, 'string', 'String-Ort bleibt im Speicher unveraendert');
    assert.equal(bySelector['#list'].children.length, 2, 'String-Ort und Hamburg werden gerendert');
    noCrashErrors(errors);
    console.log('PASS  Laden neben String-Ort: nur kaputte Eintraege werden entfernt');
  }

  for (const h of [...ungueltig, stringZahl]) {
    const ctx = boot({ [KEY]: '[]' });
    await addThroughSearch(ctx, h);
    assert.deepEqual(stored(ctx.storage), [], 'addLocation lehnt ' + h.name + ' ab');
    assert.equal(ctx.bySelector['#list'].children.length, 0, 'kein Ort fuer ' + h.name);
  }
  console.log('PASS  addLocation: null, "", fehlende Werte, Text und Strings werden abgelehnt');

  {
    const ctx = boot({ [KEY]: '[]' });
    await addThroughSearch(ctx, hamburg);
    assert.deepEqual(stored(ctx.storage), [hamburg], 'Hamburg mit echten Zahlen wird gespeichert');
    assert.equal(ctx.bySelector['#list'].children.length, 1, 'Hamburg-Karte wird gerendert');
    assert.equal(ctx.bySelector['#list'].children[0].dataset.key, '53.550,9.990');
    noCrashErrors(ctx.errors);
    console.log('PASS  addLocation Normalfall: Hamburg lat 53.55 lon 9.99');
  }

  console.log('\nAlle Orts-Speicher-Tests bestanden');
})().catch(e => { console.error('FAIL  ' + e.message); process.exit(1); });

#!/usr/bin/env node
'use strict';

// Regressionstests fuer map/dekarte.js ohne Browser und ohne Netzwerk.
// Das echte Skript laeuft in einem vm-Kontext mit minimalem DOM und Fetch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'map/dekarte.js'), 'utf8');
const ERROR_TEXT = 'Karte konnte nicht geladen werden';

function drawingContext() {
  const target = {
    measureText(text) { return { width: String(text).length * 6 }; },
    createImageData(width, height) { return { data: new Uint8ClampedArray(width * height * 4) }; },
    createLinearGradient() { return { addColorStop() { } }; },
    createPattern() { return {}; }
  };
  return new Proxy(target, {
    get(object, key) {
      if (key in object) return object[key];
      return () => { };
    },
    set(object, key, value) { object[key] = value; return true; }
  });
}

function makeElement(tag) {
  const element = {
    tagName: String(tag).toUpperCase(),
    dataset: {},
    style: {},
    hidden: false,
    clientWidth: 800,
    clientHeight: 600,
    offsetWidth: 120,
    offsetHeight: 40,
    listeners: {},
    attributes: {},
    _innerHTML: '',
    _textContent: '',
    classList: { add() { }, remove() { }, toggle() { } },
    set innerHTML(value) {
      this._innerHTML = String(value);
      this._textContent = this._innerHTML.replace(/<[^>]*>/g, '');
    },
    get innerHTML() { return this._innerHTML; },
    set textContent(value) {
      this._textContent = String(value);
      this._innerHTML = this._textContent;
    },
    get textContent() { return this._textContent; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(type, handler) {
      (this.listeners[type] || (this.listeners[type] = [])).push(handler);
    },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name] || null; },
    getContext() { return drawingContext(); },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
    },
    setPointerCapture() { },
    hasPointerCapture() { return false; },
    scrollIntoView() { }
  };
  return element;
}

const ring = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
const geometry = { type: 'MultiPolygon', coordinates: [[ring]] };
const grid = {
  bbox: { minLon: 0, maxLon: 10, minLat: 0, maxLat: 10 },
  step: 10,
  hours: ['2024-01-01T00:00:00', '2024-01-01T01:00:00'],
  generated: '2024-01-01T00:00:00Z',
  points: [{ lon: 5, lat: 5, lv: [0, 0], hz: [0, 0], wx: [0, 0], pr: [0, 0], t: [10, 10] }]
};
const states = {
  features: [{ properties: { id: 'DE-BY', name: 'Bayern' }, geometry }]
};
const germany = {
  features: [{ properties: { name: 'Deutschland' }, geometry }]
};

function jsonResponse(data) {
  return { ok: true, status: 200, json: async () => data };
}

function boot(failedUrl) {
  const bySelector = new Map();
  const root = makeElement('section');
  const stage = makeElement('div');
  const canvas = makeElement('canvas');
  const tip = makeElement('div');
  const side = makeElement('aside');
  const loading = makeElement('div');
  side.innerHTML = '<div class="dk-empty">Lädt…</div>';
  loading.textContent = 'Lade Karte…';
  bySelector.set('.dk-tip', tip);
  bySelector.set('[data-side]', side);
  bySelector.set('[data-loading]', loading);
  root.querySelector = selector => {
    if (selector === '.dk-stage') return stage;
    if (selector === 'canvas') return canvas;
    if (!bySelector.has(selector)) bySelector.set(selector, makeElement('div'));
    return bySelector.get(selector);
  };

  const document = {
    getElementById(id) { return id === 'dekarte' ? root : null; },
    createElement(tag) { return makeElement(tag); }
  };
  const fetchMock = async url => {
    const value = String(url);
    if (value === failedUrl) throw new Error('simulierter Ladefehler');
    if (value === 'map/grid.json') return jsonResponse(grid);
    if (value === 'map/bundeslaender.geojson') return jsonResponse(states);
    if (value === 'map/germany.geojson') return jsonResponse(germany);
    if (value.startsWith('https://maps.dwd.de/')) return jsonResponse({ features: [] });
    if (value.startsWith('https://api.brightsky.dev/')) return jsonResponse({ alerts: [] });
    throw new Error('Unerwarteter Fetch im Test: ' + value);
  };
  const sandbox = {
    document,
    fetch: fetchMock,
    console: { log() { }, warn() { }, error() { } },
    requestAnimationFrame() { return 1; },
    setInterval() { return 1; },
    clearInterval() { },
    performance: { now() { return 0; } },
    localStorage: { getItem() { return null; } },
    matchMedia() { return { matches: false }; },
    innerHeight: 800,
    innerWidth: 1000,
    devicePixelRatio: 1,
    addEventListener() { }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: 'map/dekarte.js' });
  return { canvas, tip, side, loading };
}

async function drain() {
  for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve));
}

function visibleText(element) {
  return element.textContent + '\n' + element.innerHTML;
}

(async () => {
  // Jeder der drei ersten Abrufe kann den gemeinsamen Ladefehler ausloesen.
  for (const failedUrl of ['map/grid.json', 'map/bundeslaender.geojson', 'map/germany.geojson']) {
    const context = boot(failedUrl);
    await drain();
    assert.match(visibleText(context.loading), new RegExp(ERROR_TEXT),
      failedUrl + ': Ladehinweis zeigt den Fehler');
    assert.match(visibleText(context.side), new RegExp(ERROR_TEXT),
      failedUrl + ': Seitenleiste zeigt den Fehler statt Lädt…');
    assert.doesNotMatch(visibleText(context.side), /Lädt…/,
      failedUrl + ': Seitenleiste bleibt nicht im Ladezustand');
    console.log('PASS Ladefehler ' + failedUrl + ': Karte und Seitenleiste zeigen den Fehler');
  }

  // Normalfall: alle drei Dateien laden, die Sidebar wird normal gerendert.
  const normal = boot(null);
  await drain();
  assert.equal(normal.loading.hidden, true, 'Normalfall: Ladehinweis wird ausgeblendet');
  assert.match(visibleText(normal.side), /Amtliche Warnungen/, 'Normalfall: Sidebar ist gerendert');
  assert.doesNotMatch(visibleText(normal.side), new RegExp(ERROR_TEXT),
    'Normalfall: kein Fehlertext in der Sidebar');
  assert.doesNotMatch(visibleText(normal.side), /Lädt…/, 'Normalfall: keine ewige Ladeanzeige');

  // Ruhiger Normalfall im Tooltip: der Pointer-Handler des echten Skripts läuft.
  const pointerMoves = normal.canvas.listeners.pointermove || [];
  assert.ok(pointerMoves.length >= 1, 'Normalfall: Pointer-Move-Handler ist verdrahtet');
  const event = { pointerId: 1, pointerType: 'mouse', buttons: 0, clientX: 400, clientY: 300 };
  pointerMoves.forEach(handler => handler(event));
  assert.equal(normal.tip.hidden, false, 'Normalfall: Tooltip ist sichtbar');
  assert.match(normal.tip.innerHTML, /hier ruhig/, 'Normalfall: Tooltip heisst „hier ruhig“');
  assert.doesNotMatch(normal.tip.innerHTML, /ruhigig/, 'Normalfall: kein Tippfehler im Tooltip');
  console.log('PASS Normalfall: Laden, Sidebar und ruhiger Tooltip');
})().catch(error => {
  console.error('FAIL ' + error.message);
  process.exitCode = 1;
});

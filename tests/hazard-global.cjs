#!/usr/bin/env node
// Regressionstest: Die UMD-Globals von hazards.js und forecast.js muessen in
// JEDEM Browser-/Test-Kontext an window haengen — nicht nur an globalThis.
//
// Gemeldeter Fehler: Im Browser-Test-Harness (vm-Kontext mit eigenem
// window-Objekt, window !== globalThis — Muster wie tests/bbk-view.cjs)
// erschien der pageerror "Cannot read properties of undefined (reading
// 'HAZ_ADVICE')". Ursache: hazards.js haengt sein API per UMD an globalThis
// (root), app.js liest aber window.SelfStormHazards (app.js:152). forecast.js
// hatte dasselbe Muster (app.js liest window.SelfStormForecast). Im echten
// Browser sind window und globalThis dasselbe Objekt — deshalb faellt das im
// normalen Browser nicht auf, im Harness schon.
//
// Geprueft:
//   1. Harness-Fall (window !== globalThis): hazards.js und forecast.js haengen
//      an BEIDEN — window.SelfStormHazards.HAZ_ADVICE (die Hinweise) und
//      window.SelfStormForecast sind da, und app.js laedt in der
//      Skript-Reihenfolge von index.html ohne pageerror durch.
//   2. Normalfall Browser (window === globalThis): unveraendert, Globals da.
//   3. Ohne Fenster-Objekt ueberhaupt (Node-Skript-artig): kein Fehler durch
//      den window-Zugriff des UMD-Wrappers, root-Zuweisung funktioniert.
//   4. Ohne hazards.js: app.js stuerzt nicht ab (Guard), die Seite bleibt
//      ladbar — die Hinweise bleiben leer statt TypeError.
//   5. Node require: module.exports unveraendert (HAZ_ADVICE da).
//
// Hinweis: trend.js haengt sein API noch nur an globalThis, waehrend app.js:439
// window.SelfStormTrend liest (mit Guard + console.error). Dasselbe Muster,
// aber nicht Teil dieses Auftrags — im Harness-Fall erscheint deshalb eine
// Konsolennachricht "trend.js fehlt", die der Test nur protokolliert.
//
// Aufruf: node tests/hazard-global.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
// Skript-Reihenfolge wie in index.html
function skripte(mitHazards) {
  const liste = ['hazards.js', 'forecast.js', 'wxicons.js', 'trend.js', 'app.js'];
  return mitHazards ? liste : liste.filter(f => f !== 'hazards.js');
}

// ---------- Minimales Fake-DOM, damit app.js beim Laden durchlaeuft ----------
// Leere Ortsmenge: render() nimmt den Zweig ohne Karten, refreshAll() wird
// nicht aufgerufen — kein Netzwerkzugriff noetig.
function el() {
  return {
    hidden: false, value: '', textContent: '', innerHTML: '', className: '', title: '',
    style: { setProperty() { } },
    classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
    dataset: {}, children: [],
    appendChild() { }, remove() { }, addEventListener() { }, setAttribute() { },
    querySelector() { return null; }, focus() { }, contains() { return false; }
  };
}

// Laedt die Skripte in einem vm-Kontext. windowEigen=true baut ein EIGENES
// window-Objekt (window !== globalThis, der Harness-Fall); false macht
// window === globalThis (echter Browser). mitHazards=false laesst hazards.js
// weg (Fall "Hazard-Modul fehlt").
function harness({ windowEigen, mitHazards = true }) {
  const konsole = [], fehler = [];
  const sandbox = {
    console: { log() { }, warn() { }, error(m) { konsole.push(String(m)); } },
    document: {
      querySelector: () => el(),
      querySelectorAll: () => [],
      getElementById: () => el(),
      createElement: () => el(),
      addEventListener() { },
      readyState: 'loading',
      head: el(), title: '', hidden: false
    },
    localStorage: { getItem: () => null, setItem() { } },
    navigator: {},
    setInterval: () => 0, clearInterval() { }, setTimeout: () => 0
  };
  if (windowEigen) sandbox.window = { addEventListener() { }, dispatchEvent() { } };
  else {
    sandbox.window = sandbox;   // echter Browser: window === globalThis
    sandbox.addEventListener = function () { };
    sandbox.dispatchEvent = function () { };
  }
  const ctx = vm.createContext(sandbox);
  for (const f of skripte(mitHazards)) {
    try {
      vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
    } catch (e) {
      fehler.push(f + ': ' + e.message);
    }
  }
  return { sandbox, fehler, konsole };
}

// ---------- 1) Harness-Fall: window !== globalThis ----------
{
  const { sandbox, fehler, konsole } = harness({ windowEigen: true });
  assert.deepEqual(fehler, [], 'Harness-Fall: kein pageerror beim Laden');
  // Die Hinweise muessen ueber window erreichbar sein (app.js liest dort):
  const HAZ = sandbox.window.SelfStormHazards;
  assert.ok(HAZ && typeof HAZ === 'object', 'Harness-Fall: window.SelfStormHazards da');
  assert.ok(HAZ.HAZ_ADVICE && typeof HAZ.HAZ_ADVICE === 'object', 'Harness-Fall: HAZ_ADVICE da');
  assert.equal(typeof HAZ.HAZ_ADVICE['Gewitter'], 'string', 'Harness-Fall: Hinweistext fuer "Gewitter"');
  assert.ok(HAZ.HAZ_ADVICE['Gewitter'].length > 0, 'Harness-Fall: Hinweistext nicht leer');
  assert.ok(sandbox.window.SelfStormForecast && typeof sandbox.window.SelfStormForecast.analyze === 'function',
    'Harness-Fall: window.SelfStormForecast da');
  // Die globalThis-Zuweisung bleibt erhalten:
  assert.ok(sandbox.SelfStormHazards && typeof sandbox.SelfStormHazards === 'object',
    'Harness-Fall: globalThis.SelfStormHazards weiterhin da');
  assert.ok(sandbox.SelfStormForecast, 'Harness-Fall: globalThis.SelfStormForecast weiterhin da');
  console.log('  INFO Harness-Fall Konsolennachrichten: ' + (konsole.join(' | ') || 'keine'));
}

// ---------- 2) Normalfall Browser: window === globalThis ----------
{
  const { sandbox, fehler } = harness({ windowEigen: false });
  assert.deepEqual(fehler, [], 'Browser-Normalfall: kein pageerror beim Laden');
  assert.ok(sandbox.window.SelfStormHazards && sandbox.window.SelfStormHazards.HAZ_ADVICE,
    'Browser-Normalfall: window.SelfStormHazards.HAZ_ADVICE da');
  assert.ok(sandbox.window.SelfStormForecast, 'Browser-Normalfall: window.SelfStormForecast da');
}

// ---------- 3) Kein window-Objekt ueberhaupt (Node-Skript-artig) ----------
{
  const sandbox = { console: { log() { }, error() { } } };
  const ctx = vm.createContext(sandbox);
  for (const f of ['hazards.js', 'forecast.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  assert.ok(sandbox.SelfStormHazards && sandbox.SelfStormHazards.HAZ_ADVICE,
    'Ohne window: globalThis.SelfStormHazards da, kein Fehler');
  assert.ok(sandbox.SelfStormForecast, 'Ohne window: globalThis.SelfStormForecast da');
}

// ---------- 4) Ohne hazards.js: app.js stuerzt nicht ab ----------
{
  const { sandbox, fehler } = harness({ windowEigen: true, mitHazards: false });
  assert.deepEqual(fehler, [], 'Ohne hazards.js: kein pageerror (Guard greift)');
  assert.equal(sandbox.window.SelfStormHazards, undefined, 'Ohne hazards.js: Modul wirklich fehlt');
  assert.ok(sandbox.window.SelfStormForecast, 'Ohne hazards.js: forecast.js laedt trotzdem');
}

// ---------- 5) Node require: module.exports unveraendert ----------
{
  const HAZ = require('../hazards.js');
  const FS = require('../forecast.js');
  assert.ok(HAZ.HAZ_ADVICE && typeof HAZ.HAZ_ADVICE['Gewitter'] === 'string', 'require: HAZ_ADVICE da');
  assert.equal(typeof FS.analyze, 'function', 'require: forecast API da');
}

console.log('PASS hazard-global.cjs — UMD-Globals an window UND globalThis, Guard ohne hazards.js, require unveraendert');

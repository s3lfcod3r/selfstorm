#!/usr/bin/env node
// Regression für Modellspalten in current, minutely_15 und daily.
// Die echten Rendering-Funktionen aus app.js laufen in einem VM-Kontext ohne
// Browser und ohne Netz. Vor den Events wird die Initialisierung abgeschnitten;
// die Funktionen selbst werden unverändert ausgeführt.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const document = {
  readyState: 'loading',
  querySelector() { return null; },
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
source = source.slice(0, source.indexOf(marker))
  + '\n  window.__test={normalizeFc,nowcastHtml,detailsHtml,nowLineHtml,sunWindHtml};\n})();';
vm.runInContext(source, sandbox, { filename: 'app.js' });
const api = sandbox.__test;

const times = Array.from({ length: 8 }, (_, i) => new Date(Date.UTC(2000, 0, 1, i * 15)).toISOString());
function response(missing) {
  const current = {
    time: '2000-01-01T00:00', temperature_2m: 2.0,
    apparent_temperature_icon_seamless: 1, apparent_temperature_gfs_seamless: 9,
    relative_humidity_2m_icon_seamless: 80, relative_humidity_2m_gfs_seamless: 70,
    wind_gusts_10m_icon_seamless: 20, wind_gusts_10m_gfs_seamless: 40,
    weather_code_icon_seamless: 1, weather_code_gfs_seamless: 3,
    is_day_icon_seamless: 1, is_day_gfs_seamless: 1
  };
  const minutely = {
    time: times,
    precipitation_icon_seamless: Array(8).fill(0),
    precipitation_gfs_seamless: Array(8).fill(2)
  };
  const daily = {
    time: ['2000-01-01', '2000-01-02', '2000-01-03'],
    precipitation_sum_icon_seamless: [1, 2, 3], precipitation_sum_gfs_seamless: [4, 5, 6],
    precipitation_probability_max_icon_seamless: [10, 20, 30],
    precipitation_probability_max_gfs_seamless: [40, 50, 60],
    wind_gusts_10m_max_icon_seamless: [20, 20, 20],
    wind_gusts_10m_max_gfs_seamless: [40, 40, 40]
  };
  const hourly = {
    time: ['2000-01-01T00:00'], wind_gusts_10m: [10], precipitation: [0],
    cape: [0], temperature_2m: [5], visibility: [20000]
  };
  if (missing) {
    minutely.precipitation_icon_seamless = Array(8).fill(null);
    daily.precipitation_sum_icon_seamless = [null, null, null];
    daily.precipitation_probability_max_icon_seamless = [null, null, null];
    daily.wind_gusts_10m_max_icon_seamless = [null, null, null];
    for (const key of ['apparent_temperature', 'relative_humidity_2m', 'wind_gusts_10m', 'weather_code']) {
      delete current[key + '_icon_seamless'];
    }
    hourly.wind_gusts_10m = [null];
    hourly.precipitation = [null];
    hourly.cape = [null];
    hourly.visibility = [null];
  }
  return { current, minutely_15: minutely, hourly, daily };
}
const dwd = { items: [], unknown: false };
const normal = api.normalizeFc(response(false));
const normalNow = api.nowcastHtml(normal);
assert.ok(normalNow.includes('Kein Regen'), 'Normalfall: bekannte Null bedeutet weiterhin kein Regen');
const normalDetails = api.detailsHtml(normal, {
  i0: 0, maxGust: 10, maxPr1h: 0, maxCape: 0, maxTemp: 5, minTemp: 5, minVis: 20000
}, null, dwd);
assert.ok(normalDetails.includes('6 mm'), 'Normalfall: Tagesnässe wird summiert');
assert.ok(normalDetails.includes('30 %'), 'Normalfall: Regenwahrscheinlichkeit wird angezeigt');
assert.ok(normalDetails.includes('2° · 80% Feuchte'), 'Normalfall: aktuelle Werte werden angezeigt');
const normalLine = api.nowLineHtml(normal);
assert.ok(normalLine.includes('2°') && normalLine.includes('1°') && normalLine.includes('20 km/h'),
  'Normalfall: Jetzt-Zeile zeigt die normalisierten Current-Werte');

const missing = api.normalizeFc(response(true));
const missingNow = api.nowcastHtml(missing);
assert.ok(missingNow.includes('Minutenwerte nicht verfügbar'), 'Fehlfall: Nowcast meldet unbekannte Minutenwerte');
assert.ok(!missingNow.includes('Kein Regen'), 'Fehlfall: Nowcast behauptet kein sicheres Trocken');
const missingDetails = api.detailsHtml(missing, {
  i0: 0, maxGust: 0, maxPr1h: 0, maxCape: 0, maxTemp: 5, minTemp: 5, minVis: null
}, null, dwd);
assert.ok(missingDetails.includes('Regen gesamt (3 T.)</div><div class="det-v">—</div>'),
  'Fehlfall: fehlende Tagesnässe ist ein Strich');
assert.ok(missingDetails.includes('Regenwahrsch. (3 T.)</div><div class="det-v">—</div>'),
  'Fehlfall: fehlende Regenwahrscheinlichkeit ist ein Strich');
assert.ok(missingDetails.includes('Sicht</div><div class="det-v">—</div>'),
  'Fehlfall: fehlende Sicht ist kein „gut“');
for (const text of ['0 mm', '0 %', '0 km/h', '0 J/kg']) {
  assert.ok(!missingDetails.includes(text), 'Fehlfall: Detail zeigt kein erfundenes ' + text);
}
const missingLine = api.nowLineHtml(missing);
assert.ok(missingLine.includes('gefühlt —') && missingLine.includes('—</span>') && !missingLine.includes('0 km/h'),
  'Fehlfall: Jetzt-Zeile zeigt fehlende Current-Werte als Strich');
assert.ok(!missingLine.includes('sonnig'), 'Fehlfall: fehlender Wettercode wird nicht als Sonne gedeutet');
const missingSunWind = api.sunWindHtml(missing);
for (const text of ['0 km/h', '0 % Luftfeuchte', 'gefühlt 0°']) {
  assert.ok(!missingSunWind.includes(text), 'Fehlfall: Sonne/Wind zeigt kein erfundenes ' + text);
}

console.log('PASS model-response');

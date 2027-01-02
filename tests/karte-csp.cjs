// Regressionstest fuer die Service-Worker-Registrierung auf karte.html.
// Normalfall zuerst: das externe Skript registriert nach dem load-Ereignis.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'karte.html'), 'utf8');
const registerSource = fs.readFileSync(path.join(root, 'sw-register.js'), 'utf8');

const registrations = [];
const listeners = {};
vm.runInNewContext(registerSource, {
  navigator: {
    serviceWorker: {
      register(url) {
        registrations.push(url);
        return Promise.resolve();
      }
    }
  },
  location: { protocol: 'https:' },
  window: {
    addEventListener(type, handler) { listeners[type] = handler; }
  },
  Promise
}, { filename: 'sw-register.js' });

assert.equal(typeof listeners.load, 'function', 'Normalfall: load-Listener ist gesetzt');
assert.deepEqual(registrations, [], 'Normalfall: noch keine Registrierung vor load');
listeners.load();
assert.deepEqual(registrations, ['./sw.js'], 'Normalfall: sw.js wird nach load registriert');

// Fehlerfall: script-src 'self' blockiert Inline-Skripte. Die Karte muss die
// Registrierung deshalb als externes Skript einbinden, nicht als Inline-Code.
const cspTag = html.match(/<meta\b[^>]*\bhttp-equiv="Content-Security-Policy"[^>]*>/i);
assert.ok(cspTag, 'CSP-Meta ist vorhanden');
const cspContent = cspTag[0].match(/\bcontent="([^"]*)"/i);
assert.ok(cspContent, 'CSP-Inhalt ist lesbar');
const scriptPolicy = cspContent[1].match(/(?:^|;)\s*script-src\s+([^;]+)/i);
assert.ok(scriptPolicy, 'script-src ist vorhanden');
assert.ok(scriptPolicy[1].includes("'self'"), 'script-src erlaubt eigene Dateien');
assert.ok(!scriptPolicy[1].includes("'unsafe-inline'"), 'Inline-Skripte bleiben blockiert');

const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
const inlineRegistration = scripts.filter(([, attributes, body]) =>
  !/\bsrc\s*=/i.test(attributes) && /serviceWorker/.test(body)
);
assert.equal(inlineRegistration.length, 0,
  'Kein Inline-Skript zur Service-Worker-Registrierung unter script-src self');
assert.equal(scripts.filter(([, attributes]) =>
  /\bsrc\s*=\s*["']sw-register\.js["']/i.test(attributes)
).length, 1, 'sw-register.js ist genau einmal extern eingebunden');

console.log('PASS karte CSP service worker registration');

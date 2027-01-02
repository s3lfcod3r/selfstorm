// SelfStorm Service Worker — die App offline oeffenbar machen, ohne die
// Warnwerte zu faelschen.
//
// Strategie:
//   App-Shell (HTML/CSS/JS/Icons/Fonts/GeoJSON)  -> stale-while-revalidate
//   Wetter-APIs (Open-Meteo, Bright Sky, BBK …)  -> NIE cachen (Network only)
// API-Antworten bleiben bewusst ungecacht: eine Stunden alte Ampel waere im
// Ernstfall eine falsch-ruhige Warnung — lieber "offline" als "ruhe".
//
// Bei einem neuen Deploy CACHE_NAME (VERSION) hochsaetzen; der activate-
// Handler unten raumt alte Caches beim naechsten Oeffnen auf.

// v25: 0.9.26 — fehlerhafte gespeicherte Orte, veraltete BBK-Meldungen,
// fehlende Wetterwerte und Zeitumrechnung korrigiert; Karte und Tests verbessert.
// v24: app.js — nach einem Aussenda abruf prüfen, ob der Ort noch existiert;
// entfernen während des Ladens kann keine alte Warnung wieder erzeugen.
// v23: index.html — die Version steht jetzt in der Fusszeile neben Impressum
// und Datenschutz; der Fehlerhinweis bleibt auch bei eingeklappten Karten sichtbar.
// v22: app.js — im geoeffneten Browser automatische Aktualisierung beim Start
// und alle 15 Minuten; geoeffnete Details bleiben dabei erhalten.
// v21: app.js — die gelbe Uebersicht nennt auf dem Desktop alle Ortsnamen
// mit ihrer Ampelfarbe, nicht nur die eine hoechste Warnung.
// v20: index.html — der gelbe Uebersichts-Kasten ist auf dem Handy ausgeblendet;
// die kompakten Orts-Karten mit Punkt und Name bleiben sichtbar.
// v19: index.html — auf schmalen Handy-Bildschirmen steht in der Orts-Zeile
// nur Punkt und Name; der Ampeltext bleibt am Desktop sichtbar.
// v18: app.js und index.html — jede Orts-Karte hat ihren eigenen
// Einklapp-Knopf. Ort und Ampel bleiben sichtbar, nur die Details werden ausgeblendet.
// v17: app.js — beim Hinzufuegen oder Entfernen eines Ortes bleiben die
// bereits geladenen Karten erhalten, statt auf "Lade Wetterdaten..." zurueckzufallen.
// v9: der Ansichten-Umschalter waechst von fuenf auf zehn Lesarten. Keine neue
// Datei (app.js bleibt unveraendert, es liest TR.ANSICHTEN), aber index.html
// und trend.js sind geaendert — neue Version, damit ein offener Tab nicht das
// alte Popup mit den fuenf Eintraegen aus dem Cache weiterserviert.
// v8: trend.js ist eine neue Datei im Shell-Cache ("So geht es weiter" ist in
// fuenf Ansichten umschaltbar). Ohne neuen Stand liefen offene Tabs weiter ohne
// die neue Datei — dieselbe Fallstelle wie bei v2 und v6.
// v7: hazards.js — "starke Hitze" (Lv3) beginnt jetzt bei 33 C statt 36 C,
// dieselbe Marke, die die Kalibrierung als amtliche Hitze-Warnung zaehlt.
// v6: hazards.js — "starker Schneefall" (Lv3) verlangt jetzt eine Menge als
// Beleg. Die Heuristik liegt im Shell-Cache, ohne neuen Stand rechneten offene
// Tabs weiter mit der alten Stufe (derselbe Fall wie bei 0.9.1).
const VERSION = "selfstorm-v25";
const SHELL_CACHE = VERSION + "-shell";
const RUNTIME_CACHE = VERSION + "-runtime";

// Alles, was die Seite zum Laufen braucht — relativ zur Scope-Wurzel.
const SHELL = [
  "./",
  "./index.html",
  "./karte.html",
  "./app.js",
  "./forecast.js",
  "./trend.js",
  "./hazards.js",
  "./bbk.js",
  "./bbk-geo.js",
  "./bbk-view.js",
  "./legal.js",
  "./wxicons.js",
  "./sw-register.js",
  "./bbk.css",
  "./tokens.css",
  "./map/dekarte.css",
  "./map/dekarte.js",
  "./manifest.json",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/icon-maskable-512.png",
  "./assets/logo.png",
  "./assets/shield.png",
  "./fonts/Orbitron.ttf"
];

// Hosts, deren Antworten niemals in einen Cache gehoeren (Live-Warnungen).
const NEVER_CACHE = [
  "api.open-meteo.com",
  "geocoding-api.open-meteo.com",
  "api.zippopotam.us",
  "api.brightsky.dev",
  "maps.dwd.de",
  "warnung.bund.de"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== SHELL_CACHE && k !== RUNTIME_CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // 1) Wetter-APIs: nur Network, nie Cache.
  if (NEVER_CACHE.includes(url.hostname)) return;

  // 2) Nur eigene Requests (gleicher Origin) behandeln.
  if (url.origin !== self.location.origin) return;

  // 2b) Live-Daten und der eigene BBK-Spiegel: niemals Cache Storage.
  // no-store muss der Worker respektieren; der Pfad deckt auch Geometrien ab.
  if (req.cache === "no-store" || url.pathname.includes("/bbk/")) return;

  // 3) Navigation: zuerst Netz (immer frisch), bei Netzfehler die Shell.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match(req).then(r => r || caches.match("./index.html")))
    );
    return;
  }

  // 4) Alle anderen eigenen Dateien: stale-while-revalidate.
  event.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(RUNTIME_CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
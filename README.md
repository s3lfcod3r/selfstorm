<div align="center">

<img src="assets/logo.png" width="240" alt="SelfStorm logo" />

**Your severe-weather & hail traffic light — multiple weather models, honestly cross-checked.**<br>
*Deine Unwetter- und Hagel-Ampel — mehrere Wettermodelle, ehrlich gegeneinander gerechnet.*

![Version](https://img.shields.io/badge/version-0.9.10-33A78C)
[![License](https://img.shields.io/badge/license-All%20rights%20reserved-8A9CAA)](LICENSE)
![Web](https://img.shields.io/badge/web-HTML%20%2B%20JS-43D3AD)
[![Live](https://img.shields.io/badge/live-wetter.selfcoder.de-6F95AD)](https://wetter.selfcoder.de)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-support%20me-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/s3lfcod3r)

**[🇬🇧 English](#-english) · [🇩🇪 Deutsch](#-deutsch)**

📰 **What's new / Neuigkeiten** → [CHANGELOG.md](CHANGELOG.md)

</div>

---

<a id="-english"></a>

## 🇬🇧 English

SelfStorm shows a simple traffic light (green/yellow/orange/red) for severe weather — especially **hail**, thunderstorms, wind and heavy rain — for **your locations**. Instead of a single source it **cross-checks several weather models** ("1 of 4 models sees thunderstorms"), so you can judge how confident a warning is. Live at **[wetter.selfcoder.de](https://wetter.selfcoder.de)**.

Part of the **Self** family (SelfMailer, SelfArchiver, SelfDashboard …) — same design system; hosted on GitHub Pages + GitHub Actions instead of Unraid.

> **TL;DR** — hail & storm traffic light · multi-model consensus · official DWD + BBK warnings · Germany map · no account

> **⚠️ Not an official warning service:** SelfStorm is a free hobby project. In an emergency, always rely on the German Weather Service (WarnWetter app / NINA) or your national weather service.

### 📑 Table of contents

[Features](#en-features) · [Data sources](#en-sources) · [Architecture](#en-architecture) · [Quick start](#en-quick-start) · [Security](#en-security) · [Tech stack](#en-tech-stack) · [Development](#en-development) · [Roadmap](#en-roadmap)

<a id="en-features"></a>

### ✨ Features

**🚦 Traffic light**
- **Location search** by place name or postal code — as many locations as you like
- **Traffic light per location** with a status bar (lamp + level in words), plain-language verdict, hazard chips and a risk outlook per 24 h
- **Model consensus** over several weather models (ICON, GFS, ECMWF, GEM via Open-Meteo)
- **Many hazards:** hail, thunderstorm, wind, heavy rain, heat, frost, black ice, snow, fog
- **Location detail:** rain nowcast, 24 h curve, gust gauge, sunrise/sunset

**🗺️ Maps & official warnings**
- **Official DWD warnings** (Bright Sky), per municipality on the map; outages are shown as such, not as "all clear"
- **BBK / MoWaS warnings** (nationwide list and warning areas on the map, all-clears labelled, expired ones filtered, refresh every 5 min while the tab is visible + manual refresh)
- **Interactive Germany map** with drag and zoom, forecast as areas, 3-day time-lapse, rain as radar areas (mm/h), districts and villages when zooming in

<a id="en-sources"></a>

### 🛰️ Data sources

| Source | Used for |
|---|---|
| [Open-Meteo](https://open-meteo.com) | Weather models (ICON, GFS, ECMWF, GEM) and geocoding |
| [Zippopotam](https://zippopotam.us) | Postal code lookup |
| [Bright Sky](https://brightsky.dev) | Official DWD warnings |
| [warnung.bund.de](https://warnung.bund.de/meldungen) | BBK / MoWaS warnings ([JSON](https://warnung.bund.de/api31/mowas/mapData.json)), mirrored into `bbk/` |
| DWD (`maps.dwd.de`) | Warning areas |
| OpenStreetMap (Overpass) | Place names for the map |

<a id="en-architecture"></a>

### 🧭 Architecture

```text
GitHub Pages (wetter.selfcoder.de)          GitHub Actions
┌───────────────────────────────┐    ┌──────────────────────────────────┐
│ index.html  traffic light     │    │ karte.yml     every 6 h          │
│ karte.html  Germany map       │    │   map/build-grid.mjs → grid.json │
│ hazards.js  shared heuristic  │◀───│ bbk.yml       every 10 min       │
│ bbk*.js     BBK warnings      │    │   warner/bbk-sync.mjs → bbk/     │
│ map/        map + GeoJSON     │    └──────────────────────────────────┘
│ app.js      traffic-light code│
│ forecast.js math core         │
└──────────────┬────────────────┘
               │
               ▼ browser fetches directly
     Open-Meteo · Bright Sky · Zippopotam · DWD
```

BBK warnings are mirrored into the repo by `bbk-sync.mjs`, because the browser cannot load them directly (CORS).

<a id="en-quick-start"></a>

### 🚀 Quick start

Open **[wetter.selfcoder.de](https://wetter.selfcoder.de)** → search your location → done. Locations stay in your browser.

To run it yourself: plain HTML/JS, no build, no API key — serve the folder with any static web server:

```bash
python -m http.server 8080
```

Open `http://localhost:8080` → the traffic light runs locally.

<a id="en-security"></a>

### 🛡️ Security

- **No account, privacy-friendly** — your locations are stored only in your browser (`localStorage`)
- **No API keys** in the website — all weather sources are free and keyless
- **Content Security Policy** on both pages: scripts only from this domain (no inline scripts), connections only to the listed weather services
- Warning texts are rendered with `textContent` (no HTML injection from foreign data); DWD requests with 12 s timeout and whitelist
- **Deliberate trade-offs** (documented): every finding of the audit of 29 Sep 2026 ([docs/PRUEFBERICHT.md](docs/PRUEFBERICHT.md)) is now fixed or obsolete (thunderstorm consensus only looks at future hours; missing temperatures no longer count as 0 °C; later DWD load errors on the map are flagged); remaining: no meteorological calibration

Security update history → [CHANGELOG.md](CHANGELOG.md) (entries marked 🔒).

<a id="en-tech-stack"></a>

### 🧱 Tech stack

| Part | Tech |
|---|---|
| Web | Plain HTML · CSS · JavaScript (no build) · Self brand tokens · Orbitron (self-hosted) |
| Map | Own map module (`map/dekarte.js`) · GeoJSON (states, municipalities) |
| Sync | Node.js scripts (BBK mirror, map grid) |
| Deploy | GitHub Pages · GitHub Actions (2 cron workflows) |

<a id="en-development"></a>

### 🛠️ Development

Concept and background: [docs/KONZEPT.md](docs/KONZEPT.md).

**Tests:**

```bash
# no framework, plain node — 10 test files, each prints "PASS ..."
for f in tests/*.cjs; do node "$f"; done
```

`tests/forecast.cjs` covers the traffic-light math (`forecast.js`): the 0–100 score, the 24-hour windows, how official DWD warnings raise a day's level, and the model consensus. `tests/hazards.cjs` covers the hazard thresholds (`hazards.js`). Both run in CI on every push (`tests.yml`).

**Design rules**

- **One source per traffic-light value.** The four level colours live in `tokens.css` (`--self-lv-calm|watch|warn|severe`), the four words in `forecast.js` (`LVWORD`). `app.js`, the favicon canvas and `map/dekarte.js` read them there, and `tests/forecast.cjs` compares both files — CSS and canvas cannot disagree anymore.
- **The word before the number.** Lamp, day tiles, today band and trend tooltip say *Ruhig / Beobachten / Warnung / Unwetter*; measurements sit behind „Mehr anzeigen". The trend chart's height is shaded in the four level colours instead of showing an unlabelled 0–100 axis.
- **Deliberately dark, deliberately legible.** `data-theme="dark"` (warning colours read stronger on dark), no text under 11px, tap targets ≥24px, visible keyboard focus, and `prefers-reduced-motion` turns the animations off. Layout is verified in a real browser at 360/390/834/1440px — overflow, contrast and colliding labels are measured, not eyeballed.
- **The level is visible before you read it.** Every card carries a coloured left edge (`.card.lv-*::before`, colours from `tokens.css`), grey while loading or failed. Search results and example places live in separate containers (`#results` / `#examples`), so a suggestion can never be read as a hit.

<a id="en-roadmap"></a>

### 🗺️ Roadmap

- [x] **Phase 1** — live traffic-light website (GitHub Pages)
- [x] ~~**Phase 2** — watcher with push and e-mail notifications~~ (removed in 0.5.0)
- [x] Official DWD warnings, interactive Germany map, BBK warnings
- [ ] **Phase 3** — polish, fix open audit findings, app

<p align="right"><a href="#-english">⬆ back to top</a></p>

---

<a id="-deutsch"></a>

## 🇩🇪 Deutsch

SelfStorm zeigt für **deine Orte** eine einfache Ampel (grün/gelb/orange/rot) für Extremwetter — besonders **Hagel**, Gewitter, Sturm und Starkregen. Statt einer einzelnen Quelle werden **mehrere Wettermodelle transparent gegeneinander gerechnet** („1 von 4 Modellen sieht Gewitter“), damit du einschätzen kannst, wie sicher eine Warnung ist. Live unter **[wetter.selfcoder.de](https://wetter.selfcoder.de)**.

Teil der **Self**-Familie (SelfMailer, SelfArchiver, SelfDashboard …) — gleiches Design-System; läuft auf GitHub Pages + GitHub Actions statt auf Unraid.

> **Kurz** — Hagel- und Unwetter-Ampel · Modell-Konsens · amtliche DWD- + BBK-Warnungen · Deutschlandkarte · kein Konto

> **⚠️ Keine amtliche Warnung:** SelfStorm ist ein freies Hobby-Projekt. Im Ernstfall gilt immer der Deutsche Wetterdienst (WarnWetter-App / NINA).

### 📑 Inhaltsverzeichnis

[Funktionen](#de-funktionen) · [Datenquellen](#de-quellen) · [Architektur](#de-architektur) · [Schnellstart](#de-schnellstart) · [Sicherheit](#de-sicherheit) · [Tech-Stack](#de-tech-stack) · [Entwicklung](#de-entwicklung) · [Roadmap](#de-roadmap)

<a id="de-funktionen"></a>

### ✨ Funktionen

**🚦 Ampel**
- **Ortssuche** nach Name oder Postleitzahl — beliebig viele Orte
- **Ampel je Ort** mit Status-Leiste (Lampe + Stufe in Worten), Klartext-Fazit, Gefahren-Chips und Risiko-Ausblick je 24 Std.
- **Modell-Konsens** über mehrere Wettermodelle (ICON, GFS, ECMWF, GEM über Open-Meteo)
- **Viele Gefahren:** Hagel, Gewitter, Sturm, Starkregen, Hitze, Frost, Glätte, Schnee, Nebel
- **Orts-Detail:** Regen-Nowcast, 24-Std.-Kurve, Böen-Anzeige, Sonnenzeiten

**🗺️ Karten & amtliche Warnungen**
- **Amtliche DWD-Warnungen** (Bright Sky), gemeindegenau auf der Karte; Ausfälle werden als Ausfall gezeigt, nicht als Entwarnung
- **BBK-/MoWaS-Warnungen** (bundesweite Liste und Warngebiete auf der Karte, Entwarnungen beschriftet, abgelaufene ausgefiltert, alle 5 min neu solange der Tab sichtbar ist + manuelles Aktualisieren)
- **Interaktive Deutschlandkarte** zum Ziehen und Zoomen, Vorhersage als Flächen, 3-Tage-Zeitraffer, Regen als Radar-Fläche (mm/h), Stadtteile und Dörfer beim Heranzoomen

<a id="de-quellen"></a>

### 🛰️ Datenquellen

| Quelle | Wofür |
|---|---|
| [Open-Meteo](https://open-meteo.com) | Wettermodelle (ICON, GFS, ECMWF, GEM) und Ortssuche |
| [Zippopotam](https://zippopotam.us) | Postleitzahl-Auflösung |
| [Bright Sky](https://brightsky.dev) | Amtliche DWD-Warnungen |
| [warnung.bund.de](https://warnung.bund.de/meldungen) | BBK-/MoWaS-Warnungen ([JSON](https://warnung.bund.de/api31/mowas/mapData.json)), gespiegelt nach `bbk/` |
| DWD (`maps.dwd.de`) | Warngebiete |
| OpenStreetMap (Overpass) | Ortsnamen für die Karte |

<a id="de-architektur"></a>

### 🧭 Architektur

```text
GitHub Pages (wetter.selfcoder.de)          GitHub Actions
┌───────────────────────────────┐    ┌──────────────────────────────────┐
│ index.html  Ampel             │    │ karte.yml     alle 6 Std.        │
│ karte.html  Deutschlandkarte  │    │   map/build-grid.mjs → grid.json │
│ hazards.js  gemeinsame Regeln │◀───│ bbk.yml       alle 10 min        │
│ bbk*.js     BBK-Warnungen     │    │   warner/bbk-sync.mjs → bbk/     │
│ map/        Karte + GeoJSON   │    └──────────────────────────────────┘
│ app.js      Ampel-Logik       │
│ forecast.js Rechen-Kern       │
└──────────────┬────────────────┘
               │
               ▼ Browser fragt direkt ab
     Open-Meteo · Bright Sky · Zippopotam · DWD
```

BBK-Warnungen spiegelt `bbk-sync.mjs` ins Repo, weil der Browser sie nicht direkt laden darf (CORS).

<a id="de-schnellstart"></a>

### 🚀 Schnellstart

**[wetter.selfcoder.de](https://wetter.selfcoder.de)** öffnen → Ort suchen → fertig. Deine Orte bleiben in deinem Browser.

Selbst betreiben: reines HTML/JS, kein Build, kein API-Key — den Ordner mit einem beliebigen statischen Webserver ausliefern:

```bash
python -m http.server 8080
```

`http://localhost:8080` öffnen → die Ampel läuft lokal.

<a id="de-sicherheit"></a>

### 🛡️ Sicherheit

- **Kein Konto, datensparsam** — deine Orte liegen nur in deinem Browser (`localStorage`)
- **Keine API-Keys** in der Webseite — alle Wetterquellen sind kostenlos und ohne Schlüssel
- **Content-Security-Policy** auf beiden Seiten: Skripte nur von dieser Domain (keine Inline-Skripte), Verbindungen nur zu den genannten Wetterdiensten
- Warntexte werden per `textContent` ausgegeben (kein HTML aus Fremddaten); DWD-Abfragen mit 12-s-Timeout und Erlaubnisliste
- **Bewusste Kompromisse** (dokumentiert): Mehrere Befunde des Prüfberichts vom 29.09.2026 ([docs/PRUEFBERICHT.md](docs/PRUEFBERICHT.md)) sind behoben (Gewitterkonsens nur noch zukünftige Stunden, fehlende Temperatur zählt nicht mehr als 0 °C, spätere DWD-Ladefehler auf der Karte werden markiert); offen bleibt: keine meteorologische Kalibrierung

Verlauf der Sicherheitsupdates → [CHANGELOG.md](CHANGELOG.md) (Einträge mit 🔒).

<a id="de-tech-stack"></a>

### 🧱 Tech-Stack

| Teil | Technik |
|---|---|
| Web | Reines HTML · CSS · JavaScript (kein Build) · Self-Marken-Tokens · Orbitron (selbst gehostet) |
| Karte | Eigenes Kartenmodul (`map/dekarte.js`) · GeoJSON (Bundesländer, Gemeinden) |
| Abgleich | Node.js-Skripte (BBK-Spiegel, Kartenraster) |
| Deploy | GitHub Pages · GitHub Actions (2 Zeitplan-Workflows) |

<a id="de-entwicklung"></a>

### 🛠️ Entwicklung

Konzept und Hintergrund: [docs/KONZEPT.md](docs/KONZEPT.md).

**Tests:**

```bash
# kein Framework, nur node — 10 Test-Dateien, jede meldet "PASS ..."
for f in tests/*.cjs; do node "$f"; done
```

Der `tests/forecast.cjs` rechnet die Ampellogik durch (`forecast.js`): Score 0–100, die 24-Stunden-Fenster, wie amtliche DWD-Warnungen eine Tagesstufe anheben und der Modell-Konsens zählt. `tests/hazards.cjs` prüft die Gefahrenschwellen (`hazards.js`). Beide laufen bei jedem Push in CI (`tests.yml`).

**Design-Regeln**

- **Pro Ampel-Wert eine Quelle.** Die vier Stufen-Farben stehen in `tokens.css` (`--self-lv-calm|watch|warn|severe`), die vier Wörter in `forecast.js` (`LVWORD`). `app.js`, das Favicon-Canvas und `map/dekarte.js` lesen dort, und `tests/forecast.cjs` vergleicht beide Dateien — CSS und Canvas können nicht mehr auseinanderlaufen.
- **Das Wort vor der Zahl.** Lampe, Tageskacheln, Heute-Band und Tooltip sagen *Ruhig / Beobachten / Warnung / Unwetter*; Messwerte stehen hinter „Mehr anzeigen". Die Höhe im Verlauf ist in den vier Stufenfarben schattiert statt eine unbeschriftete 0–100-Achse.
- **Absichtlich dunkel, absichtlich lesbar.** `data-theme="dark"` (Warnfarben wirken auf dunklem Grund stärker), kein Text unter 11px, Tipp-Ziele ≥24px, sichtbarer Tastatur-Fokus, und `prefers-reduced-motion` schaltet die Animationen aus. Das Layout läuft zur Kontrolle in einem echten Browser mit 360/390/834/1440px — Überlauf, Kontrast und sich überschneidende Beschriftungen werden gemessen, nicht angesehen.
- **Die Stufe ist sichtbar, bevor man liest.** Jede Karte hat links eine Farbkante (`.card.lv-*::before`, Farben aus `tokens.css`), grau beim Laden oder wenn Daten fehlgeschlagen sind. Suchtreffer und Beispielorte stehen in getrennten Behältern (`#results` / `#examples`), damit kein Vorschlag als Treffer gelesen wird.

<a id="de-roadmap"></a>

### 🗺️ Roadmap

- [x] **Phase 1** — Live-Ampel-Webseite (GitHub Pages)
- [x] ~~**Phase 2** — Wächter mit Push- und E-Mail-Benachrichtigung~~ (entfernt in 0.5.0)
- [x] Amtliche DWD-Warnungen, interaktive Deutschlandkarte, BBK-Warnungen
- [ ] **Phase 3** — Feinschliff, offene Prüfbefunde beheben, App

<p align="right"><a href="#-deutsch">⬆ nach oben</a></p>

---

## ☕ Support / Unterstützen

**🇬🇧** This project is free for private use and built in my spare time. If it saves you time, a coffee keeps the next update coming. No pressure, a ⭐ on the repo helps too!

**🇩🇪** Dieses Projekt ist für private Nutzung kostenlos und entsteht in meiner Freizeit. Wenn es dir Zeit spart, hält ein Kaffee das nächste Update am Laufen. Kein Muss, ein ⭐ auf dem Repo hilft auch!

<a href="https://ko-fi.com/s3lfcod3r"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" /></a>

---

## ⚖️ Lizenz / License

**🇩🇪 Alle Rechte vorbehalten.** © 2026 s3lfcod3r / SelfCoder

Du darfst die Software **privat und nicht-kommerziell** installieren und benutzen (z. B. im Homelab, über Docker oder Unraid).

**Ohne schriftliche Erlaubnis verboten:** kommerzielle Nutzung · Kopieren · Verändern · Weitergeben · Einbauen in eigene Projekte (auch Closed Source) · Verkaufen.

Details: [LICENSE](LICENSE)

**🇬🇧 All rights reserved.** © 2026 s3lfcod3r / SelfCoder

You may install and use the software **privately and non-commercially** (e.g. in your home lab, via Docker or Unraid).

**Not permitted without written permission:** commercial use · copying · modifying · redistributing · incorporating into other projects (including closed source) · selling.

Details: [LICENSE](LICENSE)

---

---

<div align="center">

**SelfStorm** · part of the Self family · Teil der Self-Familie<br>
made with ⛈️ for self-hosting

</div>

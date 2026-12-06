# 📰 Changelog

Newest version first. Version numbers were assigned afterwards from the git history.
Neueste Version zuerst. Die Versionsnummern wurden nachträglich aus der Git-Historie vergeben.

---

## 0.5.1 · December 2026
- 🇬🇧 🔒 **Hardening**: Content Security Policy on both pages, traffic-light code moved from `index.html` into `app.js` (no inline scripts), GitHub Actions pinned to fixed commits, privacy notice now lists the DWD geoserver.
- 🇩🇪 🔒 **Härtung**: Content-Security-Policy auf beiden Seiten, Ampel-Code aus `index.html` nach `app.js` verschoben (keine Inline-Skripte), GitHub-Actions auf feste Commits gepinnt, Datenschutzhinweis nennt jetzt den DWD-Geoserver.

## 0.5.0 · October 2026
- 🇬🇧 **Personal watcher removed** (hourly workflow, `warner/check.mjs`, location template and state file) — no personal location is stored in the repo any more. Website, map and BBK mirror are unchanged.
- 🇩🇪 **Persönlicher Wächter entfernt** (stündlicher Workflow, `warner/check.mjs`, Orts-Vorlage und Statusdatei) — im Repo ist kein persönlicher Ort mehr gespeichert. Webseite, Karte und BBK-Spiegel bleiben unverändert.

## 0.4.0 · October 2026
- 🇬🇧 **BBK / MoWaS warnings** on the main and map page (warning areas on the Germany map, location check, all-clears labelled); warnings mirrored into the repo every 10 min because of CORS; DWD outages are distinguished from "no warnings"; README in Self standard.
- 🇩🇪 **BBK-/MoWaS-Warnungen** auf Haupt- und Kartenseite (Warngebiete auf der Deutschlandkarte, Standortprüfung, Entwarnungen beschriftet); Warnungen werden wegen CORS alle 10 min ins Repo gespiegelt; DWD-Ausfälle werden von „keine Warnungen“ unterschieden; README nach Self-Standard.
- 📄 [docs/PRUEFBERICHT.md](docs/PRUEFBERICHT.md)

## 0.3.0 · September 2026
- 🇬🇧 Redesign with **risk ring**, hazard chips and 24 h band; **interactive, zoomable Germany map** (forecast areas, rain as radar, districts and villages, DWD warnings per municipality); watcher no longer treats outages as all-clear and debounces per event.
- 🇩🇪 Redesign mit **Risiko-Ring**, Gefahren-Chips und 24-Std.-Band; **interaktive, zoombare Deutschlandkarte** (Vorhersage-Flächen, Regen als Radar, Stadtteile und Dörfer, DWD-Warnungen je Gemeinde); der Wächter wertet Ausfälle nicht mehr als Entwarnung und entprellt pro Ereignis.

## 0.2.0 · July 2026
- 🇬🇧 **Location detail** with rain nowcast, 24 h curve, gust gauge and sun times; stronger warning colours, location button; own location in focus.
- 🇩🇪 **Orts-Detail** mit Regen-Nowcast, 24-Std.-Kurve, Böen-Anzeige und Sonnenzeiten; kontraststärkere Warnfarben, Standort-Button; eigener Ort im Fokus.

## 0.1.0 · July 2026
- 🇬🇧 First release: live **traffic-light website** (Phase 1), **watcher** with ntfy push and e-mail (Phase 2), animated Germany map with 3-day time-lapse, official DWD warnings, more hazards (heat, frost, black ice, snow, fog), Self brand kit.
- 🇩🇪 Erste Version: Live-**Ampel-Webseite** (Phase 1), **Wächter** mit ntfy-Push und E-Mail (Phase 2), animierte Deutschlandkarte mit 3-Tage-Zeitraffer, amtliche DWD-Warnungen, mehr Gefahren (Hitze, Frost, Glätte, Schnee, Nebel), Self-Brand-Kit.
- 📄 [docs/KONZEPT.md](docs/KONZEPT.md)

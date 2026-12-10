# 📰 Changelog

Newest version first. Version numbers were assigned afterwards from the git history.
Neueste Version zuerst. Die Versionsnummern wurden nachträglich aus der Git-Historie vergeben.

---

## 0.8.2 · Dezember 2026
- 🇬🇧 🛡 Civil-protection messages (BBK / MoWaS) for your location now appear in the official-warnings box of the card, together with the DWD weather warnings — e.g. drinking water, smoke, hazardous substances. Only messages whose warning area contains the location are shown.
- 🇩🇪 🛡 Meldungen des Bevölkerungsschutzes (BBK / MoWaS) für deinen Ort erscheinen jetzt im Kasten „Amtliche Warnungen" der Karte, zusammen mit den DWD-Wetterwarnungen — z. B. Trinkwasser, Rauchgase, Gefahrstoffe. Angezeigt werden nur Meldungen, deren Warngebiet den Ort enthält.

---

## 0.8.1 · Dezember 2026
- 🇬🇧 🚦 The 3-day traffic lights now include official DWD warnings: if a warning overlaps a 24-hour window and is higher than the model forecast, the window shows its level (marked "⚠ amtlich"). Top bar and daily lights no longer contradict each other.
- 🇩🇪 🚦 Die 3-Tage-Ampeln rechnen jetzt amtliche DWD-Warnungen mit ein: Überschneidet sich eine Warnung mit einem 24-Stunden-Fenster und ist sie höher als die Modell-Vorhersage, zeigt das Fenster ihre Stufe (markiert mit „⚠ amtlich"). Obere Leiste und Tagesampeln widersprechen sich nicht mehr.

---

## 0.8.0 · Dezember 2026
- 🇬🇧 ✨ **Simpler page**: the tagline now sits next to the logo; each card shows only the essentials (traffic light, official warning, verdict, rain soon, next 3 days) — curves, temperature, wind and numbers are behind "Show more".
- 🇩🇪 ✨ **Einfachere Seite**: Der Einleitungstext steht jetzt neben dem Logo; jede Karte zeigt nur das Wichtigste (Ampel, amtliche Warnung, Fazit, Regen gleich, nächste 3 Tage) — Kurven, Temperatur, Wind und Zahlen liegen hinter „Mehr anzeigen".
- 🇬🇧 🗺 The Germany map is always visible (no more show/hide toggle). The BBK messages appeared twice — now only once, collapsed below the map with the current count.
- 🇩🇪 🗺 Die Deutschlandkarte ist immer sichtbar (kein Ein-/Ausblenden mehr). Die BBK-Meldungen standen doppelt da — jetzt nur noch einmal, eingeklappt unter der Karte mit der aktuellen Anzahl.
- 🇬🇧 ☕ Ko-fi box at the bottom of the page — SelfStorm stays free and ad-free.
- 🇩🇪 ☕ Ko-fi-Kasten unten auf der Seite — SelfStorm bleibt kostenlos und werbefrei.

---

## 0.7.0 · Dezember 2026
- 🇬🇧 🎨 **Clearer cards**: each location now starts with a status bar — traffic-light lamp, level in plain words (Ruhig / Beobachten / Warnung / Unwetter) and the place name. The risk ring with its 0–100 number is gone; the 3-day outlook also shows lamp + word instead of number + bar.
- 🇩🇪 🎨 **Klarere Karten**: Jeder Ort beginnt mit einer Status-Leiste — Ampel-Lampe, Stufe in Worten (Ruhig / Beobachten / Warnung / Unwetter) und Ortsname. Der Risiko-Ring mit der Zahl 0–100 entfällt; auch der 3-Tage-Ausblick zeigt Lampe + Wort statt Zahl + Balken.
- 🇬🇧 🗺 The Germany overview now sits below your locations — your own traffic light comes first. The "View all of Germany" toggle is properly hidden when no location is saved.
- 🇩🇪 🗺 Die Deutschland-Übersicht steht jetzt unter deinen Orten — deine eigene Ampel kommt zuerst. Der Knopf „Ganz Deutschland ansehen" wird ohne gespeicherten Ort jetzt wirklich ausgeblendet.

---

## 0.6.0 · Dezember 2026
- 🇬🇧 **Audit fixes** (from [docs/PRUEFBERICHT.md](docs/PRUEFBERICHT.md)): thunderstorm consensus now only evaluates future hours (no more past hours / null arrays); missing temperature is no longer treated as 0 °C (prevents false frost / ice / heat hits in `hazards.js`); later DWD load errors on the map are now flagged, and the "live" label only shows when data is current (the `warner/check.mjs` findings are obsolete — the watcher was removed in 0.5.0).
- 🇩🇪 **Prüfbefunde behoben** (aus [docs/PRUEFBERICHT.md](docs/PRUEFBERICHT.md)): Gewitterkonsens wertet nur noch zukünftige Stunden aus; fehlende Temperatur wird nicht mehr als 0 °C gewertet (keine falschen Frost-/Glätte-/Hitze-Treffer mehr in `hazards.js`); spätere DWD-Ladefehler auf der Karte werden markiert, das „live"-Label erscheint nur bei aktuellen Daten (die `warner/check.mjs`-Befunde sind hinfällig — der Wächter wurde in 0.5.0 entfernt).
- 🇬🇧 🚦 **Warn favicon & tab title**: when any location reaches warning level, the favicon turns yellow/orange/red and the tab title gets an emoji — visible even in background tabs.
- 🇩🇪 🚦 **Warn-Favicon & Tab-Titel**: Erreicht ein Ort Warnstufe, färbt sich das Favicon gelb/orange/rot und der Tab-Titel bekommt ein Emoji — auch bei im Hintergrund liegenden Tabs sichtbar.
- 🇬🇧 📱 **Installable**: minimal web app manifest + theme color on both pages — SelfStorm can be installed from the browser ("Add to Home Screen"), with square 192/512 px icons plus a maskable variant for Android, generated from the transparent brand-kit shield `icon-512.png`; only the maskable variant gets the dark background (`tools/make-pwa-icons.py`).
- 🇩🇪 📱 **Installierbar**: minimales Web-App-Manifest + Theme-Farbe auf beiden Seiten — SelfStorm lässt sich aus dem Browser installieren („Zum Startbildschirm hinzufügen"). Quadratische App-Symbole (192/512 px) plus maskable-Variante für Android, aus dem transparenten Brand-Kit-Schild `icon-512.png` erzeugt; nur die maskable-Variante hat den dunklen Hintergrund (`tools/make-pwa-icons.py`).
- 🇬🇧 🧪 **Tests** for the shared hazard heuristic (`tests/hazards.cjs`): thresholds, missing-temperature handling, consensus inputs, label/category consistency.
- 🇩🇪 🧪 **Tests** für die gemeinsame Gefahren-Heuristik (`tests/hazards.cjs`): Schwellwerte, Behandlung fehlender Temperatur, Konsens-Eingaben, Label-/Kategorie-Konsistenz.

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

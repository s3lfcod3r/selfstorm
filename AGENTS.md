# AGENTS.md — selfstorm

Kurze Orientierung fuer KI-Assistenten. **Diese Datei zuerst lesen, nicht die grosse README.**
Zum Finden: `rg -n "BEGRIFF"`. Fuer Symbole: Serena `get_symbols_overview`/`find_symbol`.
Grosse Dateien nur zeilenweise (`sed -n`).

## Typ & Stack

- Statische Web-Seite / GitHub Pages. Kein Build-Schritt, keine API-Keys, kein Framework.
- Reines Browser-JavaScript als klassische `<script>`-Dateien (kein Modul-Bundler).

## Bauen / Testen / Starten

```bash
# Starten (irgendein statischer Server reicht, z. B. fuer Browser-Test lokal)
python -m http.server 8080      # -> http://localhost:8080

# Testen (nur node, kein Framework; 9 Dateien, jeweils "PASS ...")
for f in tests/*.cjs; do node "$f"; done
node tests/forecast.cjs         # Ampel-Rechnung (forecast.js)
node tests/trend.cjs            # fuenf Trend-Ansichten (trend.js) — inkl. „keine Stufenfarbe"
node tests/hazards.cjs          # Gefahren-Schwellen (hazards.js)
node tests/calibration.js       # Kalibrierungs-Harness (synthetische Faelle)

# Syntax-Check aller Skripte
node --check app.js
```
CI: `.github/workflows/tests.yml` (Tests + `node --check` bei jedem Push),
`bbk.yml` (BBK-Daten spiegeln, alle 10 min), `karte.yml` (grid.json, alle 6 Std.).

## Kalibrierung der Schwellen (docs/KALIBRIERUNG.md)

Die Gefahren-Schwellen in `hazards.js` werden gegen amtliche DWD-Warnungen geeicht.
Werkzeuge in `tools/` (CommonJS, Node >= 18, keylos):

```bash
node tools/calibrate.js --list                 # Faelle aus tools/cases.json zeigen
node tools/calibrate.js                        # Open-Meteo-Archivdaten -> tests/fixtures/*.json
node tools/calibrate.js --truth tools/truth-X.json  # DWD-Werte (cat/event pro Stunde) eintragen
node tools/calibrate-run.js --md --json        # Konfusionsmatrix -> docs/KALIBRIERUNG.md + matrix.json
```

Fallarchiv: `tools/cases.json` (E1–E10 echte Warnlagen, N1–N4 synthetische Negativ-/Grenzfaelle).
Die DWD-Wahrheit wird manuell nach dem DWD-Unwetterkataster verifiziert und via `--truth`
in die Fixtures geschrieben — nie erfinden. Fixtures (`tests/fixtures/`) liegen NICHT im Repo,
bis die Wahrheit steht; `tests/calibration.js` laeuft deshalb nur mit den synthetischen Faellen.

## Struktur (oberste Ebenen)

- `.github/` — CI/Workflows
- `assets/` — Icons (PWA, Favicon)
- `bbk/` — gespiegelte BBK-/MoWaS-Daten (vom Bot geschrieben, nicht von Hand aendern)
- `docs/` — `KONZEPT.md`, `PRUEFBERICHT.md`, `KALIBRIERUNG.md` (Pruefstand + Kalibrierung)
- `fonts/`, `map/` — Schriften, Canvas-Karte `dekarte.js` + GeoJSON + Vorrechner `build-*.mjs`
- `tests/` — Node-Tests (`*.cjs` / `calibration.js`, ohne Browser und ohne Netzwerk)
- `tools/` — Helfer: `make-pwa-icons.py`, `cases.json` + `calibrate*.js` (Kalibrierung)
- `warner/` — `bbk-sync.mjs` (Spiegel-Skript fuer den Workflow)

## Einstiegspunkte und wer was rechnet

- `index.html` — Ampel-Seite (ganzer CSS-Block steckt mit drin), laedt `hazards.js` → `forecast.js` → `trend.js` → `app.js`
- `karte.html` — Deutschlandkarte (`map/dekarte.js`, `bbk*.js`)
- `hazards.js` — Gefahren-Heuristik, **eine** Quelle fuer Browser und `map/build-grid.mjs` (UMD)
- `forecast.js` — reine Ampel-Rechnung: Score, 24-Stunden-Fenster, `mergeDwd`, Modell-Konsens, `dwdAlerts` (UMD, ohne DOM/Fetch, getestet). Ausserdem `LVWORD` und `LV_COL`: die eine Quelle fuer Stufen-Wort und Stufen-Farbe. `trendDays()` liefert die acht Tage (Tag 5–12) fuer die Trend-Zeile — je Modell `hoch[]`/`tief[]`, daraus spaeter Spanne und `spread`.
- `trend.js` — die Trend-Zeile „So geht es weiter" in zehn Ansichten (UMD, ohne DOM/Fetch, getestet): A Kursband, B Zwei Modelle, C Gegen die Mitte | D Kalender-Matrix (Standard), G Kompaktliste, I Zwei Haelften | E Satz zuerst, H Frost und Naesse | F Auf und ab, J Offene Tage. Eine Ansicht als HTML-String (`render`/`body`/`menu`); welche gilt, haelt `app.js` in `localStorage` unter `selfstorm.trendview.v1`. Die Abschnitte des Popups stehen in `GRUPPEN` (nicht in der id-Reihenfolge — die iden folgen der Entwicklung, nicht den Gruppen). Die graue Referenz in C ist der **Median dieser acht Tage** — kein Klima-Datensatz und dafuer kein zweiter Dienst und kein `connect-src`-Eintrag. Niemals eine Stufenfarbe (`--self-lv-*`) und nie ein Stufenwort als Aussage: die Zeile traegt sonst eine Warnung, die niemand ausgesprochen hat. Neue Ansicht = eine Funktion + ein Eintrag in `ANSICHTEN` (mit `grp`) + `BAU`; `tests/trend.cjs` prueft sie dann automatisch mit (acht Tage, keine Stufenfarbe, kein `°°`, offene Tage so oft markiert wie der Kern zaehlt).
- `app.js` — Abruf, Karten-Aufbau, Details-Rendering; UI-Sprache: Ampelwort zuerst, Zahlen hinter „Mehr anzeigen"
- `bbk.js`, `bbk-geo.js`, `bbk-view.js` — Bevoelkerungsschutz-Meldungen, Punkt-in-Flaeche, Karten-Ebene

## Regeln, die man kennen sollte

- Fremde Texte (DWD, BBK, Open-Meteo) immer per `textContent` oder `escapeHtml()` — niemals direkt in `innerHTML`.
- Ausfall != leer: „Daten nicht abrufbar" und „keine Warnung" sind verschiedene Zustaende (siehe `unknown`, `dwdFailed`).
- CSP: Skripte und Styles nur `'self'`, `connect-src` ist eine Erlaubnisliste — neue Aussendaten brauchen einen Eintrag in `index.html`.
- Kein persoenlicher Ort im Repo, Orte liegen nur im `localStorage` des Besuchers.
- Ampel-Stufe hat eine Quelle: Farben in `tokens.css` (`--self-lv-calm|watch|warn|severe`), Woerter in `forecast.js` (`LVWORD`). `app.js`, Favicon-Canvas und `map/dekarte.js` lesen dort. `tests/forecast.cjs` vergleicht `LV_COL` mit `tokens.css` — also immer BEIDE Seiten aendern.
- Seite ist bewusst dunkel: `data-theme="dark"` auf `<html>` + `<meta name="color-scheme" content="dark">`. Den Light-Block in `tokens.css` nicht aktivieren ohne ausdrueckliche Entscheidung.
- `hidden` braucht in `index.html` die globale Regel `[hidden]{display:none!important}` — ein `display:` im Autor-Stylesheet ueberschreibt sonst die Browser-Grundregel (war schon einmal ein stiller Bug in der Toolbar).
- Stufensignal hat zwei tragende Stellen: das Wort in `.status-word` und die Farbkante `.card.lv-*::before` (Farben aus `tokens.css`, grau ueber `.loading`/`.failed`). Die Klassen `lv-0..lv-4` setzt `paintCard()` in `app.js` — keine neuen Hexwerte erfinden.
- Suche: Beispiele stehen in `#examples`, echte Treffer in `#results`. Ein gemeinsamer Kasten fuehrt zu Verwechslungen (der Beispiel-Chip "Koeln" sah aus wie ein Treffer). Live-Suche laeuft ab 2 Zeichen mit 350ms Pause, Enter und `#add` gehen weiter; deutsche Treffer sortiert `deErst()` nach vorn.
- Layout laesst sich messen statt merken: statischer Server + ein Playwright-Stueck pruefen Ueberlauf, Schriftgroessen, Kontrast und Klickflaechen ueber alle Viewports. Hat in 0.8.5 vier echte Fehler gefunden, die kein Durchlesen gefunden hatte.

---
*Navigationshilfe. Bei Bedarf von Hand praeziser machen.*
# Kalibrierung

Die Schwellen in `hazards.js` werden gegen **amtliche DWD-Warnungen** geeicht —
dem wichtigsten offenen Punkt aus `PRUEFBERICHT.md`. Ground Truth ist die
DWD-Warnkategorie (1–5, Kategorie ≥ 3 = „amtliche Warnung") je Stunde und Ort.

## Vorgehen

1. **Fallarchiv:** `tools/cases.json` enthaelt die Testfaelle (E1–E10 echte
   Warnlagen, N1–N4 Negativ-/Grenzfaelle). Die historischen DWD-Werte werden
   **manuell** nach dem DWD-Unwetterkataster / warnung.bund.de-Archiv
   verifiziert — keine erfundenen Lagen.
2. **Daten laden:** `node tools/calibrate.js` holt die stündlichen
   Open-Meteo-Werte (Archive-API) pro Fall nach `tests/fixtures/<id>.json`.
   Synthetische Fälle (N2–N4) brauchen kein Netz.
3. **Wahrheit eintragen:** `node tools/calibrate.js --truth tools/truth-<id>.json`
   schreibt die DWD-Kategorien/Ereignisse pro Stunde in die Fixture.
4. **Auswerten:** `node tools/calibrate-run.js --md --json` rechnet die
   Konfusionsmatrix (Trefferquote, Fehlalarm, Stufenabweichung) und schreibt
   `docs/KALIBRIERUNG.md` + `tests/fixtures/matrix.json`.
5. **Justieren:** Schwellenänderungen in `hazards.js` nur mit Golden-Fixture
   und neuem Matrixlauf; `node tests/calibration.js` sichert die Harness ab.

## Grenze der Methode

Open-Meteo Archive liefert **Analysedaten, keine echten Forecasts** — die
Treffquoten sind damit eine **obere Schranke** für die reale Güte. Echte
Forecast-Güte (was der Wächter bei Vorhersage liefert) braucht eine
前瞻ende Archivierung; die ist bewusst vertagt.

## Status

Die Fall-Daten (DWD-Werte pro Stunde) sind noch **nicht** eingetragen —
solange `tests/fixtures/` leer ist, liefert `calibrate-run.js` nur
„keine Daten". Sobald die Wahrheit steht, erscheint hier die Matrix.

*Siehe auch `PRUEFBERICHT.md` (Abschnitt „Grenzen") und `KONZEPT.md`.*
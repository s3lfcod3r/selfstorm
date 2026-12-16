# PRÜFBERICHT

**Erstprüfung:** 2026-09-29 · Ausgangscommit `1de28ba5b2b7e339adf96ffca081323105337fe7`
**Fortschreibung:** 2026-12-15 · Stand 0.8.5
**Status heute:** Alle offenen Befunde der Erstprüfung sind **behoben** oder **hinfällig**. Offen bleibt nur die meteorologische Kalibrierung (siehe Grenzen).

## Fortschreibung 2026-12-15

| Befund von 2026-09-29 | Status heute |
| --- | --- |
| **Hoch** · `warner/check.mjs:204-208` – State trotz Versandfehler | ➖ hinfällig: der persönliche Wächter wurde in 0.5.0 entfernt, `warner/check.mjs` existiert nicht mehr |
| **Hoch** · `warner/check.mjs:106` – kein `res.ok` | ➖ hinfällig, dito |
| **Hoch** · `map/dekarte.js:167` – spätere DWD-Ladefehler nicht markiert | ✅ behoben: `dwdFailed` wird jetzt bei jedem Refresh gesetzt und zurückgenommen (`map/dekarte.js:173`, `:175`) |
| **Hoch** · `map/dekarte.js:685` – „live"-Label | ✅ behoben: `liveLbl()` zeigt „lädt…", „⚠ nicht aktuell" oder „● live" (`map/dekarte.js:677`) |
| **Mittel** · `index.html:565-576` – Gewitterkonsens wertet vergangene Stunden / null-Arrays ein | ✅ behoben: Konsens ab `nowIndex()`, `null`-Werte werden übersprungen (heute `FS.stormVotes()` in `app.js:196`, gerechnet in `forecast.js`) |
| **Mittel** · `hazards.js:45/77` – fehlende Temperatur wird 0 | ✅ behoben: `hazards.js:52` behandelt `null`/`NaN` als „unbekannt", max/min zeigen „—" statt 0° |
| **Mittel** · `hazards.js:57` – mögliche falsche Glätte | ✅ behoben: Glatteis über Wettercode 66/67, Glättegefahr nur bei bekannter Temperatur (`hazards.js:63`) |

**Regelabdeckung seitdem:**
- `node tests/hazards.cjs` — alle Gefahrenschwellen und fehlende Temperaturwerte (46 Behauptungen)
- `node tests/forecast.cjs` — Ampelrechnung: Score, 24-Stunden-Fenster, DWD-Merge, Modell-Konsens, Normalisierung der DWD-Meldungen und die Ampelwörter/-farben (125 Behauptungen). Die gerechneten Funktionen dafür stehen seit 0.8.3 gebündelt in `forecast.js` (vorher verstreut in `app.js`). Seit 0.8.4 prüft diese Datei auch, dass `LV_COL` und `--self-lv-*` in `tokens.css` dieselben Farben haben — CSS und Canvas können nicht mehr unbemerkt auseinanderlaufen
- Insgesamt 9 Test-Dateien in `tests/`, die seit 0.8.3 bei jedem Push in GitHub Actions laufen (`.github/workflows/tests.yml`), inklusive `node --check` über alle Skripte

Die Tests sind reine Node-Logik ohne Browser und ohne Netzwerk (der Abruf wird gemockt) und laufen deshalb in wenigen Sekunden.

---

## Ursprünglicher Bericht (2026-09-29)

**Status damals:** Teilweise geprüft - Gesamtprüfung nicht vollständig bestanden

### Geprüft
Statisch geprüft wurden `hazards.js`, `index.html`, `map/dekarte.js`, `map/build-*.mjs`, `warner/check.mjs` und beide Workflows. DWD-Fix und BBK-Integration sind umgesetzt.

### Behoben
- DWD-Ausfall versus leere Liste, 12s Timeout, Whitelist.
- BBK/MoWaS bundesweit auf Haupt/Kartenseite: keine Ortszuordnung, 5min Timer, manuell Refresh, Cancel gesondert, Ablaufdatum gefiltert, sichere textContent-Ausgabe.
- Tests `node tests/bbk.cjs` und `node tests/bbk-fetch.cjs` bestanden; Syntax + Diff bestanden.
- Im sichtbaren Browser Haupt- und Kartenseite der Vorschau mit 12 echten Meldungen und manuellem Refresh erfolgreich.

### Offene Befunde (Stand 2026-09-29, siehe Fortschreibung oben)

**Hoch**
- `warner/check.mjs:204-208`: State trotz Versandfehler.
- `warner/check.mjs:106`: kein `res.ok`.
- `map/dekarte.js:167`: spätere DWD-Ladefehler nicht markiert.
- `map/dekarte.js:685`: live Label.

**Mittel**
- `index.html:565-576`: Gewitterkonsens beinhaltet vergangene Stunden/null-Arrays.
- `hazards.js:45/77`: fehlende Temp wird 0.
- `hazards.js:57`: mögliche falsche Glätte.

### Grenzen
- Kein echter Nachrichtenversand getestet. *(entfällt: der Versand wurde mit dem Wächter entfernt)*
- Kein vollständiger Sicherheitstest.
- **Keine meteorologische Kalibrierung** — die Schwellen in `hazards.js` sind plausibel gesetzt, aber nicht gegen amtliche Warnstufen geeicht. Das ist weiterhin offen und die wichtigste Grenze der Bewertung.
- 5min Timer nicht über Zeitlauf beobachtet.
- Unterschiedliche Abruf-/Modellzeiten sind kein eigenständiger Fehler.

> **Fazit 2026-09-29:** Die geprüften Bereiche zeigen nachweisbare Verbesserungen (DWD-Fix, BBK-Integration, Tests). Die offenen Befunde sind **nicht** behoben; eine Gesamtprüfung kann daher **nicht** als vollständig bestanden bezeichnet werden.

> **Fazit 2026-12-15:** Die Befunde der Erstprüfung sind abgearbeitet oder mit dem Wächter entfallen. Was bleibt, ist keine Frage von Codefehlern, sondern von Einordnung: die Heuristik ist **nicht meteorologisch kalibriert**, und die Oberfläche wurde bislang nicht systematisch im Browser durchgeklickt. Beides wäre als nächstes sinnvoll.

> **Zusatz 0.8.4:** Die Layout-Änderungen (Heute-Band, Sortierung nach Warnstufe, Farbbänder im Verlauf, Deutschlandkarte im Leerzustand) sind gerechnet und im Code geprüft — die 9 Test-Dateien und `node --check` laufen durch, die Ampelwerte selbst haben sich nicht verändert. Ein **Blick im Browser** steht aber auch dafür noch aus: wie das Band auf schmalen Screenshots wirkt und ob die Beschriftungen der Stufen-Zonen nirgends die Kurve verdecken, ist ohne Bildschirm nicht beantwortbar.

> **Zusatz 0.8.5 (derselbe Tag): der fehlende Browserblick ist nachgeliefert.** Die Seite lief in einem echten Chromium (143) mit 360, 390, 834, 1280 und 1440px - leer, mit drei Orten, zu- und aufgeklappt, dazu Suche, Standortknopf, Sortierung und „zur Karte". Gemessen wurde Geometrie, Schriftgröße, Kontrast (relative Leuchtdichte gegen den tatsächlich gemischten Hintergrund) und Klickfläche - nicht nach Augenmaß. **Gefunden und behoben:** das Stufenwort im Ausblick lief über die Kartenkante (14px bei 390px, 24px bei 360px), die beiden Schwell-Wörter im Verlauf standen direkt aufeinander (9,6px Abstand bei 18px hohen Wörtern), das Suchfeld war 174px breit bei 428px Placeholder, Entfernen-✕ 2,81:1, Karten-Tipp 3,03:1 und Karten-Fuß 2,91:1, Footer-Links 18px hoch, die Werkzeugleiste 116px (beide Knöpfe untereinander), und die Beispielorte der Suche standen im selben Kasten wie ihre Treffer. **Danach 68 von 68 Prüfungen bestanden:** kein horizontaler Überlauf in keinem Viewport, kein Text unter 11px, keine Klickfläche unter 24px, kein Kontrastverstoß, keine JavaScript-Fehler, Sortierung und Heute-Band unverändert in Ordnung.
>
> Was auch damit **offen** bleibt: Schönheit. Es wurde kein Pixel angesehen - gemessen sind Geometrie und Kontrast, nicht ob die Aufteilung gefällt. Und ein echter Warnfall (Stufe 3-4 mit langem Ereignisnamen) ist nur mit eingesetzten Wörtern geprüft, nicht mit einer echten DWD-Lage. Die meteorologische Kalibrierung der Heuristik bleibt der größte offene Punkt.

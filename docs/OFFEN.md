# Offene Punkte — Kalibrierung & Auswertung

Stand: 2026-12-17 · nach 0.9.8. Punkt 1 ist erledigt, Punkte 2–4 offen.
Punkt 5 (Rendering-Test in der CI) ist erledigt — siehe unten.
Grundlage: amtliche DWD-Stundenmesswerte; belegte Faelle E1, E3, E5–E8, E10.
E2, E4, E9 bewusst unbewertet (Begruendung in tools/cases.json).

## 1. Anzeige-Bug: Ø-Stufe in der Event-Matrix ist immer "–" — ERLEDIGT (0.9.6)

**Warum es passierte:** `report()` liest `m.delta`, aber das Feld wurde nur pro
Fall gebildet (`confusion()`). Die Event-Aggregat-Zeile zählte `deltaSum`/
`deltaN` und blieb ohne `delta` — damit war `typeof m.delta === "number"`
immer false und die Spalte zeigte den Platzhalter.

**Fix:** `evaluate()` leitet nach der Aggregation selbst ab:
`t.delta = t.deltaN ? t.deltaSum / t.deltaN : null;` — und `emptyAgg()`
startet jetzt bei `delta: null` statt undefiniert.

**Test (geht weiter als der übliche Einheiten-Test):** `tests/calibration.js`
prueft erst die Zahl im Aggregat (`delta === deltaSum/deltaN`, null ohne
amtliche Stunden) und zerlegt danach die fertige Markdown-Zeile des Berichts —
die Spalte MUSS eine Zahl sein, sonst Bau Fehler. Gegengeprueft: Fix
testweise entfernt → Test rot ("delta ist Zahl bei gewitter"), Fix drin →
gruen (970 Behauptungen).

**Was die Matrix jetzt ehrlich zeigt:** gewitter -2,0 · wind -1,7 ·
starkregen -2,0 · hitze 0,0 · nebel -2,0. Hagel/Schnee/Glätte bleiben
"keine Daten" — dafür liegt nichts Belegtes vor (siehe unten).

## 2. Kalibrierungs-Frage: 33-°C-Hitze-Konvention meldet zu frueh

**Befund (gemessen):** 23 Hitze-Fehlalarme in der Matrix.

- E8 (Potsdam, 19./20.07.2022): App meldet "Hitze" ab **11:00** bis
  **21:00** Ortszeit; amtliche Warnstunden (T >= 33 C) waren 13–19 bzw.
  12–20 Uhr. Die Extreme werden korrekt erwischt (15/16), aber die
  Kanten erzeugen Fehlalarme — die App-Schwelle 30 C (lv2) vs. die
  33-C-Wahrheitskonvention: Vergleich von Aepfeln und Birnen.
- E7 (Berlin 2019): 27 "Fehlalarme", ABER Tegel maß amtlich nie >= 33 C
  (max 32,7 C) — die 33-C-Wahrheit dort ist Konvention, kein Messwert
  (steht so in truth-E7.json). Diese Zahl vor jeder Schwellen-Aenderung
  neu gewichten.
- **Frage an Sven:** App-Schwelle "Hitze" 30 C → hoeher (32–33 C), oder
  Wahrheit erweitern (T >= 30 C = cat 2, Matrix zaehlt nur cat >= 3)?
  Fruehere Warnung vs. weniger Fehlalarme.
- **Risiko:** Ueberfitting auf zwei Hitzefaelle. Erst nach Punkt 1 und
  mit mind. einem weiteren amtlich belegten Hitzefall entscheiden.

## 3. Wind: groesster Restfehler, aktuell nicht sauber kalibrierbar

- E5 (Orkan Paul 2017): 15/28 Treffer, Ø Stufe -1,4.
  E6 (Fabienne 2023): 0/13, Ø -2,3. 38 von 41 Wind-Stunden zu niedrig.
- **Blocker:** amtliche Wind-Stundenwerte (FF) enthalten nur Mittelwind,
  keine Boeen; Boeen fuer diese Jahre nicht im offenen Datensatz,
  Kataster-Portal nicht erreichbar. ERA5-Archiv zeigt Boeen systematisch
  zu niedrig — Message-Ebene unaufloesbar.
- **Weg:** Pruefen, ob ein anderer offener Datensatz Boen fuer 2017/2023
  liefert; erst dann Schwellen kalibrieren.
- **Zusaätzbefund E5 (untersucht und korrigiert in 0.9.9):** die 4
  "Schneefall"-Stunden waren **kein** Sortierfehler. Nachgemessen: mit echten
  Boeenwerten gewinnt Wind immer (Boeen 95 + code 75 → "Orkanböen" Lv4). In
  den vier Stunden (13.01. 20–21, 14.01. 00+03) lagen die Archiv-Boeen bei
  27,7–51,5 km/h — unter der Wind-Lv2-Schwelle von 55. Es gab also keinen
  Wind-Treffer, den die Ko-Kategorie haette verdrängen koennen; die Archive
  tragen fuer diese Stunden keine Böen (dieselbe Luecke wie bei E6).
  **Der echte Fehler steckte in der Schnee-Regel selbst:** code 75/86 machte im
  Alleingang Lv3 "starker Schneefall" — real bei 1,05 cm/h und +2,5 °C
  (Matsch). Lv3 verlangt jetzt ≥ 5 cm/h, der nackte Code gibt Lv2.
  Wirkung: in allen 12 Fixtures genau eine Stunde (E5 20:00 Lv3→Lv2), und die
  Wind-Zeile rueckt von 1/2/38 auf 0/3/38 (eine "zu hoch" wurde "ok").

## 4. Doku

- Die Zeitkonvention (UTC → Ortszeit, `utc_offset` je truth-Datei,
  Test `tests/calibration.js`) ist nur im Test erzwungen, nicht erklaert.
  Kurzer Abschnitt in docs/KALIBRIERUNG.md, damit der Fehler aus 0.9.3/0.9.4
  nicht erneut eingebaut wird.

## Bewusst NICHT offen (nicht vergessen)

- E2 (Hagel Stuttgart 2022): kein amtlicher Hagelbeleg im Stationsraster
  (23 Stationen geprueft).
- E4 (Boris 2024): Standort zu trocken; echter Regen lag im Erzgebirge,
  max 5,5 mm/h — unter Starkregenmarke.
- E9 (Glaette Leipzig 2022): nur untere Warnstufe (WW125), Kalibrierung
  zaehlt ab cat 3.
- E10 (Nebel Muenster 2023): amtlich belegt (140 m Sicht), aber
  Open-Meteo-Archiv hat keine Sichtweite fuer 2023 — Datenluecke.
- Hagel insgesamt: aktuell kein einziger amtlich belegter Hagelfall in den
  Fixtures (E1 war Gewitter, kein Hagel).

## 5. Rendering-Test in der CI — ERLEDIGT (0.9.8)

**Warum:** der Rechen-Kern war dicht getestet, `app.js` (Karten-Rendering) gar
nicht. Genau so rutschte 0.8.9 durch: `normalizeFc()` rechnete richtig, die
Karte zeigte trotzdem "Daten nicht abrufbar".

**Was jetzt laeuft:** `tests/render.cjs` in Chromium, alle Wetter-Abrufe gemockt
(damit die CI nicht von Live-APIs abhaengt). Vier Szenarien — Sturmlage, ruhige
Lage, Trend-Ausfall, Haupt-Ausfall — in 360/390/834/1440 px, 71 Pruefungen:
Karte wird fertig, Stufe 3+ bei Sturm, amtliche Warnung im Kasten, Trend-Leiste
vorhanden und ohne Stufenfarbe, nichts ueber der Kartenkante, kein Text unter
11 px, keine Klickflaeche unter 24 px, keine JS-Fehler, keine 404 eigene Datei.
Lokal ohne Browser: SKIP mit Hinweis. In der CI: fehlender Browser = Fehler.

**Was der Test im ersten Lauf fand (beide behoben):**
- Nowcast-Achse lief bei 360 px bis 34 px ueber die Kartenkante, sobald der
  Regen-Text lang war ("Regen — laesst in ~45 Min nach"). Achse und Text brechen
  jetzt sauber um. Vorbestehend, nicht von 0.9.7 verursacht.
- Die Trend-Beschriftungen aus 0.9.7 waren 10,6 px — unter der 11-px-Grenze aus
  0.8.5. Jetzt 11,2 px, das Datum faellt auf dem Handy weg statt kleiner zu werden.

**Gegengeprueft:** Trend-Leiste testweise entfernt -> Test rot; alte
Nowcast-Zeile eingesetzt -> Test rot. Er finds also wirklich.

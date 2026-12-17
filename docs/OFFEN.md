# Offene Punkte — Kalibrierung & Auswertung

Stand: 2026-12-18 · nach 0.9.10. Punkte 1, 2, 4 und 5 sind erledigt; offen: Punkt 3 (Wind, blockiert).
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

## 2. Hitze-Schwelle + Matrix-Abbildung — ERLEDIGT (0.9.10 und 2026-12-18, Entscheidungen Sven)

Lv3 "starke Hitze" beginnt jetzt bei 33 °C statt 36 °C — genau dort, wo die
Kalibrierung amtliche Hitze zählt (E7/E8/E11). Lv2 "Hitze" bleibt bei 30 °C.

**Gemessene Wirkung (42 amtliche Hitze-Stunden, drei Faelle):** Treffer und
Fehlalarme bleiben unveraendert (40 / 46), denn die Matrix zaehlt Lv >= 2.

**Ungefilterter Nebenbefund damals — die Stufen-Spalte wurde formal SCHLECHTER:**
vorher 36/4/2 (ok = 36, Ø 0,0), direkt nach 0.9.10 dann 9/31/2 (ok = 9,
Ø +0,6). Grund war die
Abbildung in tools/calibrate-run.js: `dwd4 = cat - 1` macht DWD-Kat 3 aus
App-Stufe 2. Die Hitze-Wahrheit besteht aber ausschliesslich aus cat-3-Stunden.
Meldet die App jetzt Lv3 ("Warnung"), gilt das in der Matrix als eine Stufe zu
hoch — obwohl "Warnung" genau das Wort ist, das der DWD fuer Kat 3 benutzt.

Zusatzbefund beim Nachmessen: die Matrix druckte diese Spalte in einer anderen
Reihenfolge als sie beschriftet war (Kopf "ok/zu hoch/zu niedrig", Zaehler
startete mit "zu hoch"). Jede Stufe-Zahl in Aelterem CHANGELOG und in
docs/KALIBRIERUNG.md war damit verkehrt herum gelabelt — bei der Wind-Zeile
unsichtbar, weil beide Werte klein waren. In 0.9.10 korrigiert, mit
Regressionstest (tests/calibration.js: "Stufen-Spalte: Reihenfolge muss zum
Spaltenkopf passen"). Die fruehere 0.9.9-Aussage "eine zu hoch wurde ok"
stimmt auch nach der Korrektur.

**Aufloesung (Entscheidung Sven, 2026-12-18):** Die Matrix bildet Hitze jetzt
selbst ab wie die App — Kat 3 → Lv3. Begründung: Die Hitze-Wahrheit besteht per
Definition aus Warnstunden (T >= 33 °C), und Kat 3 heisst beim DWD wie in der
App "Warnung". Die Regel cat−1 (Kat 2 → Lv2 "Beobachten") bleibt für
Wind/Regen/Nebel — dort ist Kat 2 schon eine Warnung. Die Matrix bestraft die
App nicht mehr dafür, dass sie Kat 3 so nennt wie der DWD.

Ergebnis: hitze-Stufe 31 ok / 0 zu hoch / 11 zu niedrig (Ø −0,4). Die
verbleibenden 11 "zu niedrig" sind keine Logikfehler, sondern echte
Datenlücken — die Station meldete >= 33 °C, das Open-Meteo-Archiv erreichte
die Marke nicht. Treffer und Fehlalarme bleiben unberührt (40 / 46), weil die
Matrix weiterhin ab Lv2 zählt; die Anhebung verschiebt ausschliesslich die
Stufenbewertung.

Was nicht gewaehlt wurde: die globale Umstellung auf `cat` fuer alle Gefahren.
Die haette Wind von 3 "ok" auf 0 gedrueckt und die Ø von −1,7 auf −2,7, weil
sie die Wind-Skala umdeutet statt nur eine inkonsequente Abbildung zu
korrigieren. Verankert in tests/calibration.js (testHitzeStufenAbbildung).

Die Vorlage mit allen durchgerechneten Schwellen steht unten in Abschnitt 2a.

## 2a. Entscheidungsvorlage Hitze (Archiv, Stand vor 0.9.10)

**Dritter Fall ist belegt (2026-12-18):** E11-hitze-rheinhessen-2020 — Alzey,
Station 00150, 08.–11.08.2020. Amtliche DWD-Stundenmesswerte, alle Stunden mit
Guete-Merkmal QN_9 = 3, 16 Warnstunden (T >= 33 °C). Das Ueberfitting-Risiko
von zwei auf drei Faellen ist damit gebannt.

**Beide Extreme durchgerechnet (Matrix, 42 amtliche Hitze-Stunden):**

| App-Schwelle | Treffer | verpasst | Fehlalarm | je Fall (Treffer/Fehlalarm) |
|---|---|---|---|---|
| 30 °C (heute) | 40 (95 %) | 2 | **46** | E11 16/23 · E7 9/18 · E8 15/5 |
| 31 °C | 39 (93 %) | 3 | 27 | — |
| 32 °C | 37 (88 %) | 5 | 20 | — |
| 33 °C (= Wahrheit) | 31 (74 %) | **11** | 8 | E11 15/6 · E7 5/1 · E8 11/1 |

**Was die drei Faelle gemeinsam zeigen:** die Fehlalarme sind fast durchgaengig
keine Logikfehler, sondern **Vorlauf an den Kanten**. Die App meldet "Hitze"
zwei bis drei Stunden frueher und eine spaeter als die Station die 33 °C
erreicht. Bei 33 °C verschwindet der Groessteil dieser Fehlalarme — dafuer
verpasst die App 11 amtliche Stunden, weil Open-Meteo-Analysedaten an
Hitzenachmittagen bis zu 1,5 °C tiefer liegen koennen als die Station.

**Der Haken an 33 °C:** E7 ist der weiche Fall — Berlin-Tegel maß 2019
nie >= 33 °C (Maximum 32,7 °C), die 33-C-Wahrheit dort ist Konvention. Bei
33 °C bricht E7 von 9/10 auf 5/10 ein, und zwar wegen einer Wahrheit, die
selbst nicht gemessen ist. E11 und E8 (hart belegt) werden besser: 15/16 und
11/16. E11 haelt 15 Treffer bei nur noch 6 statt 23 Fehlalarmen.

**Zwei weitere Moeglichkeiten, die keine Schwelle aendern:**
- Wahrheit erweitern (T >= 30 °C = cat 2); die Matrix zaehlt nur cat >= 3,
  damit waere die Kante kein "Fehlalarm" mehr — eine Zahlenspielerei, wenn der
  DWD bei 30 °C keine Warnung herausgibt.
- Hitze zweistufig melden wie der Wind (Lv2 ab 30, Lv3 ab 33) und in der Matrix
  nur Stufe-3-Treffer zaehlen. Das ist die ehrlichste Variante, weil sie der
  App-Frage "wann warne ich" und der Mess-Frage "wann war es amtlich"
  verschiedene Antworten zugesteht.

**Entscheidung liegt bei Sven** — es ist eine Warnkultur-Frage, keine
Rechenaufgabe: frueher warnen und Fehlalarme in Kauf nehmen, oder spaeter und
dafuer seltener daneben.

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
  Wind-Zeile rueckt von 2/1/38 auf 3/0/38 (eine "zu hoch" wurde "ok").

## 4. Doku — ERLEDIGT (2026-12-18)

**Zeitkonvention war nur erzwungen, nicht erklaert.** Sie steht jetzt in
docs/KALIBRIERUNG.md, Abschnitt "Wo die Daten herkommen und wie die Zeit
gerechnet wird": welcher DWD-Pfad heute gilt (der alte `observations_10_climate`
ist 404), welches Format die ZIPs haben, welche Spalte welchen Wert traegt und
dass `MESS_DATUM` UTC ist — woher das wissen alle vier betroffenen Faelle.

Der Abschnitt steht bewusst im Generator (`tools/calibrate-run.js`) und nicht
nur in der Markdown-Datei: die Doku wird aus dem Harness neu geschrieben, eine
manuelle Zeile waere beim naechsten `--md` wieder weg gewesen.

**Mitberichtigt:** zwei eigene Annahmen, die beim Nachmessen falsch waren —
`RS_IND` ist laut DWD-Metadaten "Indikator Niederschlag ja/nein" (nicht
"Schnee-Anteil"), und das Guete-Merkmal heisst bei Niederschlag/Sicht/Wetter
`QN_8`, nicht `QN_9`. Eine nicht verifizierte Schluessel-Nummer ist rausgefallen,
statt erfunden weitergeschrieben zu werden.

**README** sagte seit 0.9.4 pauschal "keine meteorologische Kalibrierung" —
seit 0.9.4/0.9.10 falsch. Ersetzt durch einen Absatz, der die Kalibrierung
nennt und ihre Grenze gleich mit (Analysedaten, keine Frueh-Prognose; Hagel/
Schnee/Glaette unbewertet). Dazu: Test-Loop korrigiert (der dokumentierte
Glob `tests/*.cjs` ueberspringt `tests/calibration.js` still — die CI macht es
richtig, die README nicht), Testzahl 10 → 12, und "Phase 3 / App" auf den
echten Stand: PWA ist laengst da (Manifest + Service Worker, offline-faehig),
eine APK bleibt bewusst ungeplant.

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

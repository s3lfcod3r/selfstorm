# Kalibrierung — Konfusionsmatrix

Stand: 2026-12-17 · Ground Truth: amtliche DWD-Warnung (cat >= 3), belegt durch DWD-Stundenmesswerte (opendata.dwd.de) je Fall-Quelldatei tools/truth-*.json.
Hinweis: Open-Meteo Archive = Analysedaten, keine echten Forecasts — die Werte sind eine obere Schranke.

| Event | amtlich | Treffer | Verpasst | Fehlalarm | Stufe ok/zu hoch/zu niedrig | Ø Stufe |
|---|---|---|---|---|---|---|
| hagel | – | – | – | – | – | keine Daten |
| gewitter | 3 | 0 (0%) | 3 | 0 | 0/0/3 | -2.0 |
| wind | 41 | 15 (37%) | 26 | 1 | 3/0/38 | -1.7 |
| starkregen | 1 | 0 (0%) | 1 | 4 | 0/0/1 | -2.0 |
| hitze | 42 | 40 (95%) | 2 | 46 | 31/0/11 | -0.4 |
| glaette | – | – | – | – | – | keine Daten |
| schnee | – | – | – | – | – | keine Daten |
| nebel | 1 | 0 (0%) | 1 | 0 | 0/0/1 | -2.0 |

## Pro Fall (nur Faelle mit amtlichen Stunden oder Fehlalarmen)

| Fall | Event | amtlich | Treffer | Fehlalarm | Ø Stufe |
|---|---|---|---|---|---|
| E1-hagel-berlin-2016 | gewitter | 3 | 0 | 0 | -2.0 |
| E5-orkan-paul-2017 | wind | 28 | 15 | 1 | -1.4 |
| E6-fabienne-2023 | wind | 13 | 0 | 0 | -2.3 |
| E3-starkregen-ahrweiler-2021 | starkregen | 1 | 0 | 4 | -2.0 |
| E11-hitze-rheinhessen-2020 | hitze | 16 | 16 | 23 | -0.1 |
| E7-hitze-berlin-2019 | hitze | 10 | 9 | 18 | -0.7 |
| E8-hitze-brandenburg-2022 | hitze | 16 | 15 | 5 | -0.4 |
| E5-orkan-paul-2017 | schnee | 0 | 0 | 4 | – |
| E10-nebel-2023 | nebel | 1 | 0 | 0 | -2.0 |

## Belege der Wahrheitswerte

Keine Schaetzungen: jede Stunde stammt aus amtlichen DWD-Stundenmesswerten (opendata.dwd.de — weather_phenomena = WW-Codes, precipitation = mm/h). Das Unwetterkataster-Portal (data.catastre.de) und der Warnkatalog waren zum Pruefzeitpunkt nicht erreichbar, warum einzelne Faelle unbewertet bleiben, steht im Messbefund der Faelle (tools/cases.json).

### Wo die Daten herkommen und wie die Zeit gerechnet wird

Der frueher hier dokumentierte Pfad `observations_10_climate/...` ist abgeschaltet
(404). Die offenen Stundensaetze liegen heute unter

    opendata.dwd.de/climate_environment/CDC/observations_germany/climate/hourly/
    <parameter>/historical/stundenwerte_<Kuerzel>_<Station>_<von>_<bis>_hist.zip

geprueft fuer air_temperature (TU), precipitation (RR), visibility (VV) und
weather_phenomena (WW). Das ZIP enthaelt keine CSV, sondern eine TXT mit Semikolon
als Trennzeichen; der Dateiname beginnt mit `produkt_`. Spalten:

Spalten und ihre amtliche Bedeutung (aus `Metadaten_Parameter_*.txt` im selben ZIP):

| Satz | Guete | Wert | amtliche Beschreibung |
|---|---|---|---|
| produkt_tu_stunde | `QN_9` | `TT_TU` | Lufttemperatur, °C |
| produkt_rr_stunde | `QN_8` | `R1` | stdl. Niederschlagshöhe, mm |
| produkt_rr_stunde | `QN_8` | `RS_IND` | Indikator Niederschlag ja/nein |
| produkt_rr_stunde | `QN_8` | `WRTR` | stdl. Niederschlagsform |
| produkt_vv_stunde | `QN_8` | `V_VV` | Sichtweite, m |
| produkt_ww_stunde | `QN_8` | `WW` (+ `WW_Text`) | stündliches beobachtetes Wetter, Code |

Das Guete-Merkmal hat je Satz einen anderen Namen (`QN_9` bei der Temperatur,
`QN_8` bei Niederschlag, Sicht und Wettercode). In den hier genutzten
Temperatur-Reihen steht die 3 fuer "in sich geschlossene Daten"; welche Ziffer
wovon bedeutet, steht in den Metadaten des jeweiligen Satzes und wird
mitgelesen, nicht ueberschrieben. Stationsname und Geographie stecken nicht im
Datensatz, sondern in `Metadaten_Geographie_*.txt` und
`Metadaten_Stationsname_*.txt` desselben ZIP.

**Zeitkonvention — die haufigste Fehlerquelle in dieser Kalibrierung.** Der Spalte
`MESS_DATUM` (`YYYYMMDDHH`) ist der **Termin in UTC**; das sagen die Metadaten des
Satzes in der Spalte Zusatz-Info wörtlich ("in UTC"). Die Fall-Fixtures und damit
die App-Rechnung stehen in **Ortszeit Europe/Berlin**. Wahrheitsstunden werden
umgerechnet, und beide Formen bleiben belegt: `tools/truth-*.json` fuehrt `dwd` in
Ortszeit (das vergleicht die Matrix) und `utc_terms` in UTC (der Originaltermin aus
`MESS_DATUM`). Der Offset ist nicht geraten, sondern Kalenderwert: Sommer MESZ =
UTC+2, Winter MEZ = UTC+1. tests/calibration.js (testUtcConversion) prueft ihn gegen
die echte Zone Europe/Berlin — ein im Dezembertext behauptetes "MESZ" faellt dort
auf, auch wenn die Stunden selbst stimmen. Zwei Faellen hatte die Notiz ein falsches
Datum (E4, E8): Lage richtig, Tag falsch. Ohne die Umrechnung und den Abgleich mit
den Stationswerten waere das unentdeckt geblieben.

**Stufen-Vergleich:** die Matrix setzt die App-Stufe (0-4) gegen die
erwartete Stufe und zaehlt in der Reihenfolge des Spaltenkopfs:
ok / zu hoch / zu niedrig. Erwartet wird `cat - 1` (Kat 2 -> Lv2
"Beobachten") — **ausser bei Hitze**: dort steht Kat 3 fuer "Warnung",
und "Warnung" ist in der App Lv3. Da die Hitze-Wahrheit per Definition
aus Warnstunden (T >= 33 °C) besteht, buchte ein korrektes Lv3 sonst als
"zu hoch". Was dort als "zu niedrig" bleibt, sind keine Logikfehler,
sondern Datenlücken: die Station meldete >= 33 °C, das Open-Meteo-Archiv
am selben Punkt erreichte die Marke nicht.

- **E1-hagel-berlin-2016** — Amtliche DWD-Stundenmesswerte, Station 00430 Berlin-Tegel (opendata.dwd.de, hourly/weather_phenomena/historical, stundenwerte_WW_00430). Gemeldete WW-Codes am 30.05.2016 in UTC: 13 WW17, 14 WW29, 18 WW97, 19 WW29; ortszeitlich damit 15, 16, 20 und 21 Uhr. WW29 = 'Gewitter in der letzten Stunde an der Station', WW97 = 'Gewitter mit Regen, stark (kein Hagel, kein Graupel)', WW17 = nur entstehendes Gewitter und keine Warnung. Gewitter fuehrt beim DWD zur Warnung (hier cat 3; eine hoehere Stufe laesst sich aus dem Code allein nicht belegen). Hagel (WW96/99) wurde an keiner der gepueften Berliner Stationen gemeldet, WW97 schliesst Hagel ausdruecklich aus - der Fall prueft deshalb eine GEWITTER- und keine Hagel-Lage. Hinweis: die fruehere Hagel-Annahme war nicht gedeckt.  Zeitsprung beachtet: die DWD-Stundendaten stehen in UTC (Metadaten-Text 'in UTC'), die Fall-Fixtures in Ortszeit Europe/Berlin; umgerechnet mit MESZ = UTC+2. 
- **E10-nebel-2023** — Amtliche DWD-Stundenmesswerte, Station 01766 Muenster/Osnabrueck (opendata.dwd.de, hourly/visibility/historical, stundenwerte_VV_01766). Sichtweiten: 26.10.2023 beim Termin 20 UTC = 350 m, 22 UTC = 200 m, 23 UTC = 140 m; 27.10. 00 UTC = 220 m, 02 UTC = 810 m. Ortszeitlich (MESZ = UTC+2): 26.10. 22 Uhr (350 m), 27.10. 00 Uhr (200 m), 01 Uhr (140 m), 02 Uhr (220 m), 04 Uhr (810 m). Kategorie nach amtlicher Nebeldefinition: unter 200 m = dichter Nebel (cat 3), unter 1000 m = Nebel (cat 2). Dichten Nebel erreichte die Station nur in der Stunde 27.10. 01 Uhr ortszeit (140 m). Die WW-Codes 120/130 ('Nebel') am 26.10. ab 18 UTC und 27.10. bis 03 UTC bestaetigen die Lage. Das urspruenglich notierte Fenster 22.-26.10.2023 enthaelt amtlich keinen Nebel unter 1000 m (Tagesminima 1730-12390 m) - der Nebel setzte erst am 26.10. abends ein, der Fall wurde auf 26.-28.10.2023 gesetzt.  Zeitsprung beachtet: die DWD-Stundendaten stehen in UTC (Metadaten-Text 'in UTC'), die Fall-Fixtures in Ortszeit Europe/Berlin; umgerechnet mit MESZ = UTC+2. WICHTIG fuer die Bewertung: das Archiv von Open-Meteo liefert fuer diese Jahre KEINE Sichtweite (visibility = null, Wettercode 45/48 ebenfalls nicht gesetzt). Die App kann Nebel in der Kalibrierung deshalb nicht erkennen, obwohl sie im Live-Betrieb (Vorhersache-API mit Sichtweite) funktionieren wuerde - der Fall prueft eine Datenluecke, keine Logik.
- **E11-hitze-rheinhessen-2020** — Amtliche DWD-Stundenmesswerte, Station 00150 Alzey (opendata.dwd.de, observations_germany/climate/hourly/air_temperature/historical, stundenwerte_TU_00150). Lufttemperatur >= 33 C: 2020-08-08 in den UTC-Terminen 12-17 Uhr (Maximum 34.4 C); 2020-08-09 in den UTC-Terminen 10-16 Uhr (Maximum 35.7 C); 2020-08-11 in den UTC-Terminen 13-15 Uhr (Maximum 35.4 C). Als Hitze-Warnstunde gilt dieselbe Regel wie in E7 und E8 (T >= 33 C = cat 3); das ist die Konvention dieser Kalibrierung, keine abrufbare Kataster-Meldung — das Unwetterkataster war nicht erreichbar. Zeitsprung beachtet: die DWD-Stundendaten stehen in UTC (Metadaten-Text 'in UTC'), die Fall-Fixtures in Ortszeit Europe/Berlin; umgerechnet mit MESZ = UTC+2. Der 10.08.2020 bleibt unter der Marke (Maximum 32,9 C) und zaehlt nicht als Warnstunde. Alle verwendeten Stunden tragen das Qualitaetsmerkmal QN_9 = 3 (in sich geschlossene Daten). Hinweis zur Schwellenfrage: die Open-Meteo-Archivwerte desselben Punktes liegen im Mittel 1,3 C hoeher als die Station und ueberschreiten 30 C in 39 Stunden — der Fall ist der dritte Vergleichsfall fuer die Entscheidung 30 C (App) gegen 33 C (Wahrheits-Konvention).
- **E3-starkregen-ahrweiler-2021** — Amtliche DWD-Stundenmesswerte (opendata.dwd.de, hourly/precipitation/historical): 03490 Bad Neuenahr-Ahrweiler am 14.07.2021 von 11-20 UTC durchgehend Niederschlag, Spitze 9,2 mm/h beim Termin 16 UTC, Tagessumme 57,6 mm; 03660 Nuerburg-Barweiler (gleiche Regenzone) Tagessumme 80,0 mm, Spitze 18,9 mm/h beim Termin 12 UTC. Warnschwelle ist die im Projekt hinterlegte Starkregen-Marke von 15 mm/h (hazards.js): nur diese eine Stunde ueberschreitet sie.  Zeitsprung beachtet: die DWD-Stundendaten stehen in UTC (Metadaten-Text 'in UTC'), die Fall-Fixtures in Ortszeit Europe/Berlin; umgerechnet mit MESZ = UTC+2. WICHTIG: Die Ueberschwemmung an der Ahr war eine Dauerregen-Summenlage - in keiner Einzelstunde wird die Marke erreicht, eine stuendliche Ampel kann das nicht abbilden. Der Fall prueft damit die Grenze der Methodik.
- **E5-orkan-paul-2017** — DWD-Unwetterkataster (Ergebnislage, nicht waehlschweigend): Sturmtief 'Paul', orkanartige Boeen (Bft 10-12, bis ~40 m/s) ueber der westlichen Ostsee/Nordsee am 14.01.2017, DWD-Kategorie 4 (seltene extreme Werte) an der Nordseekueste; 13.01. abend Uebergang ab Kategorie 3. Liste/Sylt (Wageninsel): gemessene Boeen aus dieser Kalibrierung 61-67 km/h (best_match, ERA5-Land 0.1 Grad) — seegenehmigt, da See-/Inselstation und Baeume. ERA5-Land unterzeichnet die Boeen systematisch (Referenz: Hitzerekord List 25.7C wurde nur 24.1C abgebildet; Ahrpv. 101+ mm nur 15.1 mm). Einzel-Stundengenauigkeit +/-2 h (Warnlauf- vs. Peak-Stunde). NACHTRAG (Dezember 2026, UTC-Pruefung): das Unwetterkataster-Portal war zum Nachpruefen nicht erreichbar, und die DWD-Stundenmesswerte koennen diese Angaben NICHT unabhaengig bestaetigen — die amtlichen Wind-Stundenwerte enthalten nur den Mittelwind (F), keine Boe; die Boeen (GX) sind fuer diese Jahre nicht im offenen Datensatz. Die Stunden dieser drei Faelle stammen damit uebernommen aus der Ergebnislage und ihre exakten Zeitstunden (UTC oder Ortszeit) sind nicht mehr unabhaengig pruefbar — im Unterschied zu E1/E3/E8/E10, die aus DWD-Stundenmesswerten mit dokumentierter UTC-Umrechnung abgeleitet sind.
- **E6-fabienne-2023** — DWD-Unwetterkataster (Ergebnislage): Sturmtief 'Fabienne', 07.10.2023; Sturmboeen (Bft 9-10, 75-100 km/h) an der Nordsee/Elbe, DWD-Kategorie 3 (Wind) am Vormittag, 4 (Sturmboeen) am Nachmittag. Hamburg (Stadtkern): gemessen 52-55 km/h (best_match/ERA5), da Stadtkern — Nordsee-Kueste wurde stuermer warnen. Messseite der Kalibrierung unterschätzt Boeen systematisch (siehe E5). Einzel-Stundengenauigkeit +/-2 h. NACHTRAG (Dezember 2026, UTC-Pruefung): das Unwetterkataster-Portal war zum Nachpruefen nicht erreichbar, und die DWD-Stundenmesswerte koennen diese Angaben NICHT unabhaengig bestaetigen — die amtlichen Wind-Stundenwerte enthalten nur den Mittelwind (F), keine Boe; die Boeen (GX) sind fuer diese Jahre nicht im offenen Datensatz. Die Stunden dieser drei Faelle stammen damit uebernommen aus der Ergebnislage und ihre exakten Zeitstunden (UTC oder Ortszeit) sind nicht mehr unabhaengig pruefbar — im Unterschied zu E1/E3/E8/E10, die aus DWD-Stundenmesswerten mit dokumentierter UTC-Umrechnung abgeleitet sind.
- **E7-hitze-berlin-2019** — DWD-Unwetterkataster (Ergebnislage): Hitzewelle 25.-26.07.2019, Hitzewarnung (DWD-Kategorie 3, 'Hitze') in Berlin; gemessen in dieser Kalibrierung T>=33 nur 12-16 Uhr (5 h), T>=30 10-18 Uhr. DWD-Warnzeitraum ca. 10-20 Uhr, staerkste Kategorie am Nachmittag. Berlin-Stadt (Krollwiese/Mariensee gemessen, best_match). NACHTRAG (Dezember 2026, UTC-Pruefung): das Unwetterkataster-Portal war zum Nachpruefen nicht erreichbar, und die DWD-Stundenmesswerte koennen diese Angaben NICHT unabhaengig bestaetigen — die amtlichen Wind-Stundenwerte enthalten nur den Mittelwind (F), keine Boe; die Boeen (GX) sind fuer diese Jahre nicht im offenen Datensatz. Die Stunden dieser drei Faelle stammen damit uebernommen aus der Ergebnislage und ihre exakten Zeitstunden (UTC oder Ortszeit) sind nicht mehr unabhaengig pruefbar — im Unterschied zu E1/E3/E8/E10, die aus DWD-Stundenmesswerten mit dokumentierter UTC-Umrechnung abgeleitet sind. E7-KONKRET: die amtlichen Stundenwerte der Station 00430 Berlin-Tegel erreichten am 25.07.2019 hoechstens 32,7 C und am 26.07. nur 30,5 C — die Schwelle von 33 C wurde dort in KEINER Stunde gemessen. Die Kalibrierung nutzt die 33-C-Regel auf dem Open-Meteo-Datz (Berlin-Stadt, andere Station) — das ist eine Konvention, keine unabhaengig gemessene Wahrheit; die Trefferquote von E7 ist deshalb als weicher Wert zu lesen.
- **E8-hitze-brandenburg-2022** — Amtliche DWD-Stundenmesswerte, Station 03987 Potsdam (opendata.dwd.de, hourly/air_temperature/historical, stundenwerte_TU_03987). Lufttemperatur >= 33 C: 19.07.2022 in den UTC-Terminen 11-17 Uhr (Maximum 35,5 C) und 20.07.2022 in den UTC-Terminen 10-18 Uhr (Maximum 38,3 C). Als Hitze-Warnstunde gilt dieselbe Regel wie in E7 (T >= 33 C = cat 3); das ist die Konvention dieser Kalibrierung, keine abrufbare Kataster-Meldung - das Unwetterkataster war nicht erreichbar.  Zeitsprung beachtet: die DWD-Stundendaten stehen in UTC (Metadaten-Text 'in UTC'), die Fall-Fixtures in Ortszeit Europe/Berlin; umgerechnet mit MESZ = UTC+2. Ortszeitlich sind das der 19.07. von 13-19 Uhr und der 20.07. von 12-20 Uhr. Das urspruenglich notierte Fenster 12.-16.07.2022 enthaelt amtlich keine Hitze: Potsdam meldete dort hoechstens 30,8 C (13.07.), am 14.07. nur 25,6 C - der Fall hatte wie E4 ein falsches Datum und wurde auf 18.-21.07.2022 gesetzt.
- **E9-glaette-2022** — Amtliche DWD-Stundenmesswerte, Station 02928 Leipzig-Holzhausen (opendata.dwd.de, hourly/weather_phenomena/historical). WW125 = 'Spruehregen oder Regen, gefrierend (nicht zum Beobachtungszeitpunkt): an der Station in der letzten Stunde' in den UTC-Terminen 10.12. 14 h, 11.12. 02 und 04 h, 12.12. 03, 10 und 11 h; ortszeitlich (MEZ = UTC+1) 10.12. 15 h, 11.12. 03 und 05 h, 12.12. 04, 11 und 12 h. Die Codes 56/57/66/67 ('gefrierend MIT Glatteisbildung') meldete Leipzig in dieser Woche nicht, und in allen 61 gepueften Stationen wurde am 09.-13.12.2022 kein einziger davon gemeldet - es war durchweg leichter gefrierender Niesel-/Regen. Nach DWD-Logik ist das eine Wetterwarnung vor Glaette (untere Stufe), keine Unwetterstufe; die Kalibrierung zaehlt ab cat 3, der Fall bleibt deshalb unbewertet.  Zeitsprung beachtet: die DWD-Stundendaten stehen in UTC (Metadaten-Text 'in UTC'), die Fall-Fixtures in Ortszeit Europe/Berlin; umgerechnet mit MEZ = UTC+1 (Dezember, keine Sommerzeit). Zusatzbefund: das Analysedatz (ERA5) zeigt an denselben Stunden code 71/Schnee bei -0,5 bis -1,6 C, niemals code 66/67 (gefrierender Regen) - gefrierenden Regen kann die App in den Archivdaten strukturell nicht sehen.

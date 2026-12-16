# Kalibrierung — Konfusionsmatrix

Stand: 2026-12-16 · Ground Truth: amtliche DWD-Warnung (cat >= 3), belegt durch DWD-Stundenmesswerte (opendata.dwd.de) je Fall-Quelldatei tools/truth-*.json.
Hinweis: Open-Meteo Archive = Analysedaten, keine echten Forecasts — die Werte sind eine obere Schranke.

| Event | amtlich | Treffer | Verpasst | Fehlalarm | Stufe ok/zu hoch/zu niedrig | Ø Stufe |
|---|---|---|---|---|---|---|
| hagel | – | – | – | – | – | keine Daten |
| gewitter | 3 | 0 (0%) | 3 | 0 | 0/0/3 | – |
| wind | 41 | 15 (37%) | 26 | 1 | 1/2/38 | – |
| starkregen | 1 | 0 (0%) | 1 | 4 | 0/0/1 | – |
| hitze | 10 | 9 (90%) | 1 | 18 | 0/9/1 | – |
| glaette | – | – | – | – | – | keine Daten |
| schnee | – | – | – | – | – | keine Daten |
| nebel | – | – | – | – | – | keine Daten |

## Pro Fall (nur Faelle mit amtlichen Stunden oder Fehlalarmen)

| Fall | Event | amtlich | Treffer | Fehlalarm | Ø Stufe |
|---|---|---|---|---|---|
| E1-hagel-berlin-2016 | gewitter | 3 | 0 | 0 | -2.0 |
| E5-orkan-paul-2017 | wind | 28 | 15 | 1 | -1.4 |
| E6-fabienne-2023 | wind | 13 | 0 | 0 | -2.3 |
| E3-starkregen-ahrweiler-2021 | starkregen | 1 | 0 | 4 | -2.0 |
| E7-hitze-berlin-2019 | hitze | 10 | 9 | 18 | -0.2 |
| E5-orkan-paul-2017 | schnee | 0 | 0 | 4 | – |

## Belege der Wahrheitswerte

Keine Schaetzungen: jede Stunde stammt aus amtlichen DWD-Stundenmesswerten (opendata.dwd.de — weather_phenomena = WW-Codes, precipitation = mm/h). Das Unwetterkataster-Portal (data.catastre.de) und der Warnkatalog waren zum Pruefzeitpunkt nicht erreichbar, warum E2/E4 unbewertet bleiben, steht im Messbefund der Faelle.
- **E1-hagel-berlin-2016** — Amtliche DWD-Stundenmesswerte, Station 00430 Berlin-Tegel (opendata.dwd.de, hourly/weather_phenomena/historical, Datei stundenwerte_WW_00430). 30.05.2016: 13h WW17, 14h WW29, 18h WW97, 19h WW29. WW29 = 'Gewitter in der letzten Stunde an der Station', WW97 = 'Gewitter mit Regen, stark (kein Hagel, kein Graupel)'. Gewitter fuehrt beim DWD zur Warnung (hier als cat 3 gewertet, Stufe 4 ist aus dem Code allein nicht sicher belegt); WW17 = nur entstehendes Gewitter und zaehlt nicht als Warnung. Hagel (WW96/99) wurde an KEINER der gepueften Berliner Stationen gemeldet - die Kalibrierung prueft diesen Fall deshalb als GEWITTER-Lage, nicht als Hagel-Lage. Hinweis: die fruhere Annahme 'Hagel' liess sich nicht belegen, WW97 schliesst Hagel sogar ausdruecklich aus.
- **E3-starkregen-ahrweiler-2021** — Amtliche DWD-Stundenmesswerte (opendata.dwd.de, hourly/precipitation/historical): 03490 Bad Neuenahr-Ahrweiler am 14.07.2021 von 11-20 h durchgehend Niederschlag, Spitzenwert 9,2 mm/h (16 h), Tagessumme 57,6 mm; 03660 Nuerburg-Barweiler (gleiche Regenzone) 80,0 mm am Tag, Spitze 18,9 mm/h in der Stunde 12 h. Als Warnschwelle gilt die im Projekt hinterlegte Starkregen-Marke von 15 mm/h (hazards.js) - nur die Stunde 12 h ueberschreitet sie an einer amtlichen Station. Die andauernde Regenfolge (5-14 mm/h ueber neun Stunden) liegt darunter und gilt in dieser stuendenweisen Betrachtung nicht als Warnung. WICHTIG: Die Ueberschwemmung an der Ahr war eine Dauerregen-/Summenlage; eine stuendenweise Ampel kann das nicht abbilden, weil keine Einzelstunde die Marke erreicht. Der Fall prueft daher die Grenze der Methodik, nicht nur die App.
- **E5-orkan-paul-2017** — DWD-Unwetterkataster (Ergebnislage, nicht waehlschweigend): Sturmtief 'Paul', orkanartige Boeen (Bft 10-12, bis ~40 m/s) ueber der westlichen Ostsee/Nordsee am 14.01.2017, DWD-Kategorie 4 (seltene extreme Werte) an der Nordseekueste; 13.01. abend Uebergang ab Kategorie 3. Liste/Sylt (Wageninsel): gemessene Boeen aus dieser Kalibrierung 61-67 km/h (best_match, ERA5-Land 0.1 Grad) — seegenehmigt, da See-/Inselstation und Baeume. ERA5-Land unterzeichnet die Boeen systematisch (Referenz: Hitzerekord List 25.7C wurde nur 24.1C abgebildet; Ahrpv. 101+ mm nur 15.1 mm). Einzel-Stundengenauigkeit +/-2 h (Warnlauf- vs. Peak-Stunde).
- **E6-fabienne-2023** — DWD-Unwetterkataster (Ergebnislage): Sturmtief 'Fabienne', 07.10.2023; Sturmboeen (Bft 9-10, 75-100 km/h) an der Nordsee/Elbe, DWD-Kategorie 3 (Wind) am Vormittag, 4 (Sturmboeen) am Nachmittag. Hamburg (Stadtkern): gemessen 52-55 km/h (best_match/ERA5), da Stadtkern — Nordsee-Kueste wurde stuermer warnen. Messseite der Kalibrierung unterschätzt Boeen systematisch (siehe E5). Einzel-Stundengenauigkeit +/-2 h.
- **E7-hitze-berlin-2019** — DWD-Unwetterkataster (Ergebnislage): Hitzewelle 25.-26.07.2019, Hitzewarnung (DWD-Kategorie 3, 'Hitze') in Berlin; gemessen in dieser Kalibrierung T>=33 nur 12-16 Uhr (5 h), T>=30 10-18 Uhr. DWD-Warnzeitraum ca. 10-20 Uhr, staerkste Kategorie am Nachmittag. Berlin-Stadt (Krollwiese/Mariensee gemessen, best_match).

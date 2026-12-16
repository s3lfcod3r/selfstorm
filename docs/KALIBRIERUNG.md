# Kalibrierung — Konfusionsmatrix

Stand: 2026-12-16 · Ground Truth: amtliche DWD-Warnung (cat >= 3), nach dem DWD-Unwetterkataster / warnung.bund.de-Archiv.
Hinweis: Open-Meteo Archive = Analysedaten, keine echten Forecasts — die Werte sind eine obere Schranke.

| Event | amtlich | Treffer | Verpasst | Fehlalarm | Stufe ok/zu hoch/zu niedrig | Ø Stufe |
|---|---|---|---|---|---|---|
| hagel | – | – | – | – | – | keine Daten |
| gewitter | – | – | – | – | – | keine Daten |
| wind | 41 | 15 (37%) | 26 | 1 | 1/2/38 | – |
| starkregen | – | – | – | – | – | keine Daten |
| hitze | 10 | 9 (90%) | 1 | 18 | 0/9/1 | – |
| glaette | – | – | – | – | – | keine Daten |
| schnee | – | – | – | – | – | keine Daten |
| nebel | – | – | – | – | – | keine Daten |

## Pro Fall (nur Faelle mit amtlichen Stunden oder Fehlalarmen)

| Fall | Event | amtlich | Treffer | Fehlalarm | Ø Stufe |
|---|---|---|---|---|---|
| E5-orkan-paul-2017 | wind | 28 | 15 | 1 | -1.4 |
| E6-fabienne-2023 | wind | 13 | 0 | 0 | -2.3 |
| E7-hitze-berlin-2019 | hitze | 10 | 9 | 18 | -0.2 |
| E5-orkan-paul-2017 | schnee | 0 | 0 | 4 | – |

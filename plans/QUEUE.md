# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1570 | Sichtbarer Overlay-Backdrop schluckt den Logout-Klick (fifagg) | Nach dem Schließen eines Overlays blockiert kein sichtbarer `et-overlay-runtime-backdrop` mehr einen Klick; die fifagg-Logout-Spec läuft 8/8 grün. | Suspect (fifagg-Session 11.12., next.129): distinct-hosts logout spec 3/8 rot, ein sichtbarer Backdrop liegt über dem Button. Erst nachstellen (Core-Scenario oder Storybook), dann Ursache; Bite + Shot, dist in fifagg `node_modules`. Daneben Suspect, nicht nachgestellt (0/5 allein): 128→129 scrollable-masks schreibt Masken einen Frame später, Ticker-Diff auf public-home einmal im Gate. | Builder |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert: Flow 01, 02, 03 (von Tom bestätigt), 04 (auf Seed-Nutzern, echte bringt Flow 10), 05, 06 (Schritte 3–5; Fall-Ansicht: Richtungstext einmal, Fallzahl), 07 E, 08 D, 09. Schrift-Pflicht mit Inter als Startschrift (5a62ea9734) und Flow 08 F samt Fall-Ansicht bei zwei Breiten (cb384d8511) auf frischer tomflix-Kopie verifiziert. Fallname einmal (cdd3bcb25b, Screenshot fehlt), Flow-07-Test grün (27a32eddf5). Flow 10 A–C gebaut, C live auf tomflix-Kopie verifiziert (3b35792f72: gleicher Merge → bereit, sichtbarer → „prüft“). Flow 10 D und E live auf tomflix-Kopie verifiziert (c610642963/9e346a0a98/d33e76eb03/1edc686b02, 32a6996d7f: Wartetext nennt die gemergte Änderung, echter Agent änderte nichts Unnötiges; vorher auf alter Basis, „Geändert: 1 Fall“; „Gesehen“ → bereit). Flow 10 Schritt 5 verifiziert (angepasste Skizze gemergt ohne Reste, f10m-05/06). Alle Flows verifiziert. Kopie für Toms Durchsicht steht (/home/tom/dev/tomflix-review; Start und Prompts in plan.md „Tom review pass“). Wartet auf Toms Durchsicht; Tom macht sie als manuellen Testlauf, sobald die übrigen Zeilen fertig sind (09.12.). | Builder |
| B1569 | `ready` wartet 60 s auf eine Zelle, die nie kommt | `ready` wartet nicht auf die Zelle einer zurückgezogenen Richtung und ist auf foundations-colors in Sekunden fertig. | Gefunden in B1568 (306f4ca263) auf einer tomflix-Kopie: ready foundations-colors 61 s, wartet 60 s auf eine Zelle der zurückgezogenen Richtung a. Verdacht: gilt auch für v2-Skizzen mit zurückgezogener Richtung; erst auf einer v2-Skizze nachstellen, eine v1-Skizze allein ist kein Fall (keine Nutzer). Bite: Zeit vorher/nachher. | Builder |
| HOLD | Halt für Toms Testlauf | Sobald Tom sagt, dass er testet, und nach den dann laufenden Teilen ändert niemand `apps/studio-v2` oder `libs/studio` und keiner pusht, bis Tom „weiter“ sagt; nur rote CI darf einen Commit ohne Push bekommen. | Tom 11.12., Q1 ok; Tom 11.12. nachmittags: wieder nach hinten geschoben; greift erst auf Toms Ansage. Doc meldet Tom, wenn der Checkout still steht. | Builder |

## Geparkt

Nach Toms OK (10.12.) über dem Limit von 15; der Builder nimmt sie in dieser Reihenfolge nach den offenen Zeilen.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |

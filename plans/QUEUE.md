# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert: Flow 01, 02, 03 (von Tom bestätigt), 04 (auf Seed-Nutzern, echte bringt Flow 10), 05, 06 (Schritte 3–5; Fall-Ansicht: Richtungstext einmal, Fallzahl), 07 E, 08 D, 09. Schrift-Pflicht mit Inter als Startschrift (5a62ea9734) und Flow 08 F samt Fall-Ansicht bei zwei Breiten (cb384d8511) auf frischer tomflix-Kopie verifiziert. Fallname einmal (cdd3bcb25b, Screenshot fehlt), Flow-07-Test grün (27a32eddf5). Flow 10 A–C gebaut, C live auf tomflix-Kopie verifiziert (3b35792f72: gleicher Merge → bereit, sichtbarer → „prüft“). Flow 10 D und E live auf tomflix-Kopie verifiziert (c610642963/9e346a0a98/d33e76eb03/1edc686b02, 32a6996d7f: Wartetext nennt die gemergte Änderung, echter Agent änderte nichts Unnötiges; vorher auf alter Basis, „Geändert: 1 Fall“; „Gesehen“ → bereit). Flow 10 Schritt 5 verifiziert (angepasste Skizze gemergt ohne Reste, f10m-05/06). Alle Flows verifiziert. Kopie für Toms Durchsicht steht (/home/tom/dev/tomflix-review; Start und Prompts in plan.md „Tom review pass“). Toms Testlauf läuft (11.12., HOLD aktiv). Befunde, nach „weiter“: (1) Solange der Agent eine Richtung noch zeichnet, steht in allen Zellen „Leer: die Richtung rendert nichts.“ (Toms Shot, Runde 1, a–c); der Hinweis aus B1510 (64ec8e743f) gilt erst für eine fertige Richtung, vorher zeigt die Zelle den Fortschritt („zeichnet a“). Bite: Flow-01-Assertion im Schritt „3 Richtungen“. (2) Logo-Farben werden Produktfarben (Tom 11.12., Q1 nein, Q2 ok): bei einem Produkt ohne gemergte Farben schlägt jede Logo-Richtung eigene Farben vor und zeichnet damit, keine Platzhalter; nach der Wahl legt der Agent aus ihren Farben die Skizze `foundations/colors` an (übrige Rollen abgeleitet), Tom mergt sie. Platzhalter (B1448) bleiben für andere Teile vor den Farben. Bite: Flow-01-Assertion (Logo-Richtung ohne Platzhalter, nach Wahl offene Farb-Skizze). | Builder |
| HOLD | Halt für Toms Testlauf | Sobald Tom sagt, dass er testet, und nach den dann laufenden Teilen ändert niemand `apps/studio-v2` oder `libs/studio` und keiner pusht, bis Tom „weiter“ sagt; nur rote CI darf einen Commit ohne Push bekommen. | Tom 11.12., Q1 ok; Tom 11.12. nachmittags: wieder nach hinten geschoben; greift erst auf Toms Ansage. Doc meldet Tom, wenn der Checkout still steht. | Builder |

## Geparkt

Nach Toms OK (10.12.) über dem Limit von 15; der Builder nimmt sie in dieser Reihenfolge nach den offenen Zeilen.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |

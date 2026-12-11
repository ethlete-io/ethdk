# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert: Flow 01, 02, 03 (von Tom bestätigt), 04 (auf Seed-Nutzern, echte bringt Flow 10), 05, 06 (Schritte 3–5; Fall-Ansicht: Richtungstext einmal, Fallzahl), 07 E, 08 D, 09. Schrift-Pflicht mit Inter als Startschrift (5a62ea9734) und Flow 08 F samt Fall-Ansicht bei zwei Breiten (cb384d8511) auf frischer tomflix-Kopie verifiziert. Fallname einmal (cdd3bcb25b, Screenshot fehlt), Flow-07-Test grün (27a32eddf5). Flow 10 A–C gebaut, C live auf tomflix-Kopie verifiziert (3b35792f72: gleicher Merge → bereit, sichtbarer → „prüft“). Flow 10 D und E live auf tomflix-Kopie verifiziert (c610642963/9e346a0a98/d33e76eb03/1edc686b02, 32a6996d7f: Wartetext nennt die gemergte Änderung, echter Agent änderte nichts Unnötiges; vorher auf alter Basis, „Geändert: 1 Fall“; „Gesehen“ → bereit). Flow 10 Schritt 5 verifiziert (angepasste Skizze gemergt ohne Reste, f10m-05/06). Alle Flows verifiziert. Kopie für Toms Durchsicht steht (/home/tom/dev/tomflix-review; Start und Prompts in plan.md „Tom review pass“). Wartet auf Toms Durchsicht; Tom macht sie als manuellen Testlauf, sobald die übrigen Zeilen fertig sind (09.12.). | Builder |
| B1563 | Bereite Seiten-Skizze fehlt im Baum | Eine Skizze im Status „bereit“ (pages-overview) steht in Studio v2 im Baum des Produkts. | Gefunden in B1560 s5 auf einer tomflix-Kopie; Verdacht, nicht geprüft. Bite: Kopie mit bereiter Skizze pages-overview → Baum zeigt sie. | Builder |
| B1564 | Falscher Hinweis zu ViewEncapsulation beim SDK-Override | „bereit“ rät bei einer Override-Skizze nicht mehr, `ViewEncapsulation.None` wegzulassen; das Gerüst braucht es für die globale `.et-button`. | Gefunden in B1557 s4f auf einer tomflix-Kopie; Verdacht. Bite: Override-Skizze von components/button → bereit ohne diesen Hinweis. | Builder |
| B1565 | Altpfad für alte Skizzen-Ordner entfernen | Der Agent-`wait` kennt kein altes Layout mehr (shared/-Ordner → old-sketches/); Studio v2 hat keine Nutzer (Tom 11.12.). | Gefunden in B1557 s4f bei foundations-colors. Bite: alter Pfad gelöscht, Flow 01–09 grün. | Builder |
| B1566 | Beispieldaten anlegen und Bilder dorthin umziehen | Ein Agent im Produkt legt mit einem `et design`-Befehl Datensätze in `sample-data/` an, zieht ein Bild aus `assets/` hinein und führt es per Input in einen Part; tomflix zieht damit seine ~78 Poster um (Tom 11.12., Q1). | Die tomflix-Session (tomflix-b1283-64) blieb vor Schritt 1 stehen: kein Befehl für Datensätze; ihr Tool-Stand in node_modules nennt sample-data nirgends (Verdacht: veraltet, B1558 ist gemergt). Erst prüfen, ob ein aktueller Build reicht. Bite: tomflix-Kopie, Poster „1917“ → Beispiel in der Asset-Ansicht, Filmkarte zeigt es über ihr Input. | Builder |
| HOLD | Halt für Toms Testlauf | Nach B1557 und den dann laufenden Teilen ändert niemand `apps/studio-v2` oder `libs/studio` und keiner pusht, bis Tom „weiter“ sagt; nur rote CI darf einen Commit ohne Push bekommen. | Tom 11.12., Q1 ok; nach Toms Pause hinter B1557 verschoben; solange Tom weg ist, rückt der Hold weiter nach hinten statt Leerlauf zu erzeugen, und greift erst, wenn Tom zurück ist. Doc meldet Tom, wenn der Checkout still steht. | Builder |

## Geparkt

Nach Toms OK (10.12.) über dem Limit von 15; der Builder nimmt sie in dieser Reihenfolge nach den offenen Zeilen.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |

# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert: Flow 01, 02, 03 (von Tom bestätigt), 04 (auf Seed-Nutzern, echte bringt Flow 10), 05, 06 (Schritte 3–5; Fall-Ansicht: Richtungstext einmal, Fallzahl), 07 E, 08 D, 09. Schrift-Pflicht mit Inter als Startschrift (5a62ea9734) und Flow 08 F samt Fall-Ansicht bei zwei Breiten (cb384d8511) auf frischer tomflix-Kopie verifiziert. Fallname einmal (cdd3bcb25b, Screenshot fehlt), Flow-07-Test grün (27a32eddf5). Flow 10 A–C gebaut, C live auf tomflix-Kopie verifiziert (3b35792f72: gleicher Merge → bereit, sichtbarer → „prüft“). Flow 10 D und E live auf tomflix-Kopie verifiziert (c610642963/9e346a0a98/d33e76eb03/1edc686b02, 32a6996d7f: Wartetext nennt die gemergte Änderung, echter Agent änderte nichts Unnötiges; vorher auf alter Basis, „Geändert: 1 Fall“; „Gesehen“ → bereit). Flow 10 Schritt 5 verifiziert (angepasste Skizze gemergt ohne Reste, f10m-05/06). Alle Flows verifiziert. Kopie für Toms Durchsicht steht (/home/tom/dev/tomflix-review; Start und Prompts in plan.md „Tom review pass“). Wartet auf Toms Durchsicht; Tom macht sie als manuellen Testlauf, sobald die übrigen Zeilen fertig sind (09.12.). | Builder |
| B1557 | Geerbte SDK-Komponenten im Baum, Override als Skizze | Genutzte SDK-Komponenten stehen als „geerbt“ im Baum (ungenutzte nicht), Klick zeigt sie in den Themes des Produkts mit ihren Nutzern; ein Override ist eine Änderungs-Skizze mit Pflicht-Grund, danach „überschrieben“ mit Unterschied zum SDK; eine Lücke löst das Produkt selbst; die SDK-Skizze aus Flow 03 nur, wenn die Base zum eigenen Checkout gehört. | Tom (11.12., Q1 ok): Base ist für Nutzer schreibgeschützt, Foundation vor Override. Nach B1554 (gleiche Baum-Regel) und B1556. Bite: tomflix-Kopie mit et-button zeigt components/button „geerbt“; Override-Skizze ohne Grund verweigert. Aus B1554 (96c114d582): Icons innerer SDK-Komponenten (z. B. Chevron in et-select) zählen noch nicht als genutzt; die Nutzungs-Suche hier deckt sie mit ab. Screenshot aus Studio. | Builder |
| B1562 | `create` einer Foundation legt die falsche an | `create` für foundations/typography legt foundations/typography an, nicht ein Gerüst foundations-radius. | Gefunden in B1557 s4e (a5d8018a44) auf einer tomflix-Kopie; Ursache offen. Bite: create typography → Ordner und Inhalt typography. | Builder |
| HOLD | Halt für Toms Testlauf | Nach B1557 und den dann laufenden Teilen ändert niemand `apps/studio-v2` oder `libs/studio` und keiner pusht, bis Tom „weiter“ sagt; nur rote CI darf einen Commit ohne Push bekommen. | Tom 11.12., Q1 ok; nach Toms Pause hinter B1557 verschoben; solange Tom weg ist, rückt der Hold weiter nach hinten statt Leerlauf zu erzeugen, und greift erst, wenn Tom zurück ist. Doc meldet Tom, wenn der Checkout still steht. | Builder |

## Geparkt

Nach Toms OK (10.12.) über dem Limit von 15; der Builder nimmt sie in dieser Reihenfolge nach den offenen Zeilen.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |

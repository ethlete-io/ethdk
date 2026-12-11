# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert: Flow 01, 02, 03 (von Tom bestätigt), 04 (auf Seed-Nutzern, echte bringt Flow 10), 05, 06 (Schritte 3–5; Fall-Ansicht: Richtungstext einmal, Fallzahl), 07 E, 08 D, 09. Schrift-Pflicht mit Inter als Startschrift (5a62ea9734) und Flow 08 F samt Fall-Ansicht bei zwei Breiten (cb384d8511) auf frischer tomflix-Kopie verifiziert. Fallname einmal (cdd3bcb25b, Screenshot fehlt), Flow-07-Test grün (27a32eddf5). Flow 10 A–C gebaut, C live auf tomflix-Kopie verifiziert (3b35792f72: gleicher Merge → bereit, sichtbarer → „prüft“). Flow 10 D und E live auf tomflix-Kopie verifiziert (c610642963/9e346a0a98/d33e76eb03/1edc686b02, 32a6996d7f: Wartetext nennt die gemergte Änderung, echter Agent änderte nichts Unnötiges; vorher auf alter Basis, „Geändert: 1 Fall“; „Gesehen“ → bereit). Flow 10 Schritt 5 verifiziert (angepasste Skizze gemergt ohne Reste, f10m-05/06). Alle Flows verifiziert. Kopie für Toms Durchsicht steht (/home/tom/dev/tomflix-review; Start und Prompts in plan.md „Tom review pass“). Wartet auf Toms Durchsicht; Tom macht sie als manuellen Testlauf, sobald die übrigen Zeilen fertig sind (09.12.). | Builder |
| B1535 | SDK-Teil behält nach Merge den Skizzen-Selektor | Auch nach dem Merge einer SDK-Teil-Skizze (z. B. Button) nennt der Nutzer-Code das Teil mit festem Tag, nicht `et-variant-sdk-components-button-b`. | Aus „After the flows“ (Flow 07 F). Für Produktteile erledigt (8872fb2f7f); für SDK-Teile offen (sketch-actions.mts:1166/1174). Bite: SDK-Button-Skizze mergen, Nutzer nennt festen Tag. | Builder |
| B1536 | Neues Produkt bekommt kein Logo | `create` eines neuen Produkts legt neben Schrift, Abstand und Radius auch eine Logo-Skizze an (das Logo gehört immer dem Produkt), statt nur einen Hinweis zu drucken. | Aus „After the flows“ (Foundations, blog-Lauf). Abstand und Radius erledigt; Logo nur Hinweis (create.mjs:379). Bite: frisches Produkt hat nach dem ersten create eine Logo-Skizze. | Builder |
| B1537 | Unter-Skizze sagt „zeichnet a“, obwohl nichts gezeichnet wird | Eine neue Unter-Skizze zeigt „zeichnet“ nur, wenn der Agent wirklich zeichnet, nicht für die unveränderte Kopie des Parents, während er auf Tom wartet. | Aus „After the flows“ (D4). Unklar: copyHash nur für Runden-Kopien. Erst nachstellen; lässt es sich nicht nachstellen, fällt die Zeile mit dem Log weg. | Builder |

## Geparkt

Nach Toms OK (10.12.) über dem Limit von 15; der Builder nimmt sie in dieser Reihenfolge nach den offenen Zeilen.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1463 | `edit` einer Foundation dauert fast drei Minuten | `edit` (und jeder andere Befehl, der die Containerbreiten der Nutzer misst) braucht auch für ein Teil mit vielen Nutzern nur Sekunden: eine Foundation (Icons, Farben, Schrift …) hat keine Containerbreite und wird nicht gemessen; ein Nutzer wird pro Aufruf höchstens einmal gemessen und gerendert, nicht erneut in jeder Rekursion. | Teil 1 erledigt (7e079e5c42, icons 4,1 s → 0,2 s). Kaltstart auf der Kopie stellt Toms ~3 Min nicht nach. B1503 is in: next run's time log shows the cause (.ethlete/logs/design-step-times.jsonl). | Builder |

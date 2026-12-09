# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert: Flow 01, 02, 03 (von Tom bestätigt), 04 (auf Seed-Nutzern, echte bringt Flow 10), 05, 06 (Schritte 3–5; Fall-Ansicht: Richtungstext einmal, Fallzahl), 07 E, 08 D, 09. Läuft: Flow 08 F (Screenshot nach Merge auf frischer Kopie), Schrift-Pflicht beim Anlegen mit Inter als Startschrift; danach Flow 10. | Builder |
| B1293 | Abstände und Radien als SDK-Tokens | `libs/components` liest Abstände und Radien aus Tokens statt festen Werten, sodass ein Produkt mit SDK-Basis sie überschreibt und geerbte Komponenten wie der Button folgen (Tom 09.12.: Geerbtes ist Startwert, nie fix). | Offen, nach B1283. | Builder |
| B1294 | Bild lädt doppelt bei Priorität (et-picture) | `et-picture` mit `hasPriority` in `@ethlete/cdk` lädt neben der gewählten `<source>` auch das Ersatz-`<img src>` (bei fifa.gg 3–7 MB pro Teaser); nur die vom Browser gewählte Quelle darf laden. Verdacht: `img` wird vor den `<source>`-Attributen eingefügt. Ein Test im echten Browser belegt es; Fix-Version an die fifagg-frontend-Session. | Offen, nach B1293 (Fund aus fifagg-frontend, 09.12.). | Builder |

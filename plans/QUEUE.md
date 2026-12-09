# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert und von Tom bestätigt: Flow 01, 02, 03 (Commits im git log). Gebaut, noch nicht belegt (Shot auf tomflix-clean-Kopie fehlt): Flow 09, 04, 07 (E: Button-Füllung leckt, f7e4 läuft), 05 E/F/G (Replay f5r2 läuft), 08 D (f8d3 läuft). Wartet auf Tom: f7f2 – lässt ein Merge eines SDK-Parts Nutzer über `@ethlete/components` unverändert? | Builder |

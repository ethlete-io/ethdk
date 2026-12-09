# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. Flow 09 C2: create --parent findet den Parent per Name, Ziel oder Ordner und reicht den Import weiter. | Plan plans/studio-v2/plan.md. Verifiziert: Flow 01, 02, 03 (von Tom bestätigt), 04 (auf Seed-Nutzern, echte bringt Flow 10), 05, 07 E, 08 D, 09. Läuft: Flow 06 (Schritt 3 verifiziert, jetzt Schritte 4–5), Flow 08 F (leere Desktop-Zelle nach dem Merge, f8g bei Codex); danach Flow 10. Wartet auf Tom: Webfonts für Produkte. Wartet auf Tom: f7f2 – lässt ein Merge eines SDK-Parts Nutzer über `@ethlete/components` unverändert? | Builder |
| B1292 | Reservierungen beendeter Agenten | `agent-sessions` gibt die Reservierungen eines beendeten Agenten selbst frei, sodass niemand auf einen `release`-Befehl von Tom wartet (Tom 09.12.); ein Test mit einem beendeten Agenten belegt es. | Offen, nach B1283. | Builder |
| B1293 | Spacing und Radius als SDK-Tokens | Spacing und Radius werden Tokens in `libs/components`, sodass ein Override des Produkts auch geerbte Komponenten erreicht (Tom 09.12., Foundations). | Offen, nach B1283. | Builder |
| B1293 | Abstände und Radien als SDK-Tokens | `libs/components` liest Abstände und Radien aus Tokens statt festen Werten, sodass ein Produkt mit SDK-Basis sie überschreibt und geerbte Komponenten wie der Button folgen (Tom 09.12.: Geerbtes ist Startwert, nie fix). | Offen, nach B1283. | Builder |

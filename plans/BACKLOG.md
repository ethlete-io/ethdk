# Backlog

Arbeit für den Builder, wenn kein Plan-Schritt und keine Zeile in [QUEUE.md](QUEUE.md) offen ist (Tom 07.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1573 | `ready` findet ein laufendes Studio bei anderem TMPDIR nicht | `ready` findet das laufende Studio v2 unabhängig vom TMPDIR des Aufrufers und überspringt Zellbilder nie stillschweigend. | Gefunden in B1569 (11.12.): unter `heavy.mjs` (eigenes TMPDIR) überspringt ready die Zellbilder in 1 ms, Zeiten falsch. Suspect: Studio-Fundort liegt in `os.tmpdir()`; trifft jeden, dessen Shell-TMPDIR vom Studio-Prozess abweicht. Bite: ready mit fremdem TMPDIR findet die Zellen. | Builder |

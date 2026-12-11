# Backlog

Arbeit für den Builder, wenn kein Plan-Schritt und keine Zeile in [QUEUE.md](QUEUE.md) offen ist (Tom 07.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1571 | SDK-Ansicht lädt Teile pro Zelle und aktualisiert nicht | Die geerbte SDK-Ansicht lädt jede Komponentenklasse einmal statt pro Theme-Zelle und zeigt eine geänderte Nutzer-Komponente ohne Neuladen. | Gefunden in B1557 s2 (11.12.): jede Zelle lädt den Part-Einstieg mit eigenem `t=` (mehr NG0912); offene SDK-Ansicht bleibt nach Änderung alt, Neuladen hilft. Bite: Ladezahl pro Klasse vorher/nachher, e2e-Assertion fürs Nachladen. | Builder |
| B1572 | Asset-Ansicht listet Größen doppelt, Fall zeigt Slug | Eine erzeugte Größe gleich der Quelle steht einmal da, ein Fall heißt nach dem Titel des Datensatzes. | Gefunden in B1566 (11.12.): „400 × 600 Quelle“ und „400 × 600 webp“; Fall „alien-das-unheimliche-wesen-…“ statt Titel. Bite: Unit-Test der Liste und des Labels. | Builder |
| B1573 | `ready` findet ein laufendes Studio bei anderem TMPDIR nicht | `ready` findet das laufende Studio v2 unabhängig vom TMPDIR des Aufrufers und überspringt Zellbilder nie stillschweigend. | Gefunden in B1569 (11.12.): unter `heavy.mjs` (eigenes TMPDIR) überspringt ready die Zellbilder in 1 ms, Zeiten falsch. Suspect: Studio-Fundort liegt in `os.tmpdir()`; trifft jeden, dessen Shell-TMPDIR vom Studio-Prozess abweicht. Bite: ready mit fremdem TMPDIR findet die Zellen. | Builder |

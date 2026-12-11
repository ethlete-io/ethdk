# Backlog

Arbeit für den Builder, wenn kein Plan-Schritt und keine Zeile in [QUEUE.md](QUEUE.md) offen ist (Tom 07.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1574 | Override-Gerüst rendert anders als „vorher“ | Das Override-Gerüst einer SDK-Komponente rendert dieselbe Markup-Form wie „vorher“ (z. B. `<button et-button>`), auch wenn keine Nutzer-Datei die Komponente schon verwendet. | Gefunden in B1557 s4c (11.12.): ohne Verwendung zeigt „vorher“ `<button et-button>`, das Gerüst `<et-button />`; nicht auf tomflix. Erst auf einer tomflix-Kopie nachstellen (Override eines geerbten, ungenutzten Teils). Bite: Unit-Test des Gerüsts. | Builder |

# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1777 | Studio merkt sich den Stand | Projekt, Produkt, Schritt und Zoom überstehen Reload und Neustart | offen | Subagent |
| B1778 | Kommentar kennt den Bereich | Ein Kommentar auf einem Frame speichert den Bereich (Überschrift, Button …) nicht (section: null im echten Lauf), der Agent bekommt ihn darum nicht. Suspect: Klickpunkt wird nicht über sectionAt aufgelöst (B1771) | offen | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

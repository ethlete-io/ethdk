# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1778 | Kommentar kennt den Bereich | Ein Kommentar auf einem Frame speichert den Bereich (Überschrift, Button …) nicht (section: null im echten Lauf), der Agent bekommt ihn darum nicht. Suspect: Klickpunkt wird nicht über sectionAt aufgelöst (B1771) | offen | Subagent |
| B1779 | Fester Ablehnen-Chip | Studio setzt in jeder Runde als ersten Chip „Nichts davon“ (kurz, damit weitere Chips in die Zeile passen); der Agent schreibt 1-3 Chips nur zur Dimension des Schritts (Farben: wärmer, kräftiger); keine Zustimmungs-Chips wie „Passt so“, nichts zum Text der Beispielseite | OK (Tom) | Subagent |
| B1780 | Explorer statt Schrittliste | Links ein Baum: Foundations (Farben, Schrift, Abstände, Icons, Logo), später Komponenten und Seiten; beim Einrichten füllen sich die Knoten nacheinander (Fortschritt), keine eigene Schrittliste; Klick auf einen fertigen Knoten zeigt sein Aktuell auf der Beispielseite, „Daran weiterarbeiten“ startet dort eine neue Runde | OK (Tom) | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

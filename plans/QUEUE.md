# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1762 | Schrift | Agent schlägt Schriften vor, live auf der Leinwand, Ergebnis in den Foundations | läuft | Subagent |
| B1763 | Abstände | Agent schlägt Abstandsskala vor, live auf der Leinwand, Ergebnis in den Foundations | wartet | Subagent |
| B1764 | Icons | Agent schlägt ein Icon-Set vor, live auf der Leinwand, Ergebnis in den Foundations | wartet | Subagent |
| B1765 | Logo | Agent schlägt Logo-Varianten vor (Fall 1: nichts da), live, Ergebnis in den Foundations | wartet | Subagent |
| B1766 | Testlauf Foundations | Tom klickt den ganzen Ablauf Start → Logo in einem Rutsch | wartet auf B1765 | Tom |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

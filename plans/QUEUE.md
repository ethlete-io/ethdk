# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1791 | Startseite: erster Entwurf | Nach dem Logo baut der Agent in einem Zug einen ganzen Entwurf der Startseite aus deinen Grundlagen; links erscheint „Seiten → Startseite“, die Leinwand zeigt die Seite als Desktop und Handy | Neu (Tom 17.12.: vorbereiten) | Subagent |
| B1792 | Startseite: Abschnitt für Abschnitt | Nach dem Entwurf geht der Agent die Seite von oben nach unten durch: je Abschnitt Alternativen oder „passt“ | Wartet auf Toms Antworten (Q1-Q3) | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

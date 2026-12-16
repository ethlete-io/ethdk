# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1789 | Erledigter Kommentar-Pin taucht wieder auf | Tom (Tomflix, Logo): der Kommentar „irgendwie ist das T so langweilig“ wurde mit einer neuen Runde beantwortet und „Bogen-T“ übernommen, trotzdem steht Pin 1 wieder auf dem Logo; ein beantworteter Kommentar zeigt keinen Pin mehr | Neu (Tom 16.12.), Fehler | Subagent |
| B1790 | Kommentare sammeln, gemeinsam senden | Ein Kommentar ist erst ein Entwurf mit Pin (änder- und löschbar), der Agent baut noch nichts; der Senden-Knopf des Chats schickt alle Entwürfe plus Eingabetext in einer Nachricht und heißt dann z. B. „3 Kommentare senden“; mit Entwürfen darf das Eingabefeld leer sein | OK (Tom) | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

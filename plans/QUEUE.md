# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1781 | Fragen: Mehrfachwahl nur bei vereinbaren Antworten | Bei „Wer soll die Seite nutzen?“ war Mehrfachwahl an, obwohl „Nur ich selbst“ die anderen ausschließt (und zwei Antworten „Empfehlung“ trugen); Fragen mit sich ausschließenden Antworten werden Einfachwahl, oder die Optionen werden so formuliert, dass sie kombinierbar sind | Neu (Tom 16.12.), nach seinem Test | Subagent |
| B1782 | Eigene Antwort als letzte Option | „Eigene Antwort“ steht immer ganz unten, direkt über ihrem Textfeld (heute steht „Weiß ich nicht, empfiehl mir was“ dazwischen); „Weiß ich nicht“ schließt bei Mehrfachwahl die anderen Antworten aus | Neu (Tom 16.12.), nach seinem Test | Subagent |
| B1783 | Chip-Klick sendet sofort | Ein Klick auf einen Antwort-Chip (auch „Nichts davon“) schickt die Nachricht direkt an den Agenten, statt nur das Eingabefeld zu füllen | Neu (Tom 16.12.), nach seinem Test | Subagent |
| B1784 | Studio-Aktionen im Chat abgesetzt | Nachrichten, die Studio bei einer Aktion schreibt („Richtung … übernommen“, „Daran weiterarbeiten …“), stehen als schmale graue Zeile in der Mitte statt als eigene Sprechblase; was Tom tippt oder per Chip schickt, bleibt Sprechblase | OK (Tom) | Subagent |
| B1786 | Kein „Weiß ich nicht“ bei der Startfrage | Bei „Was hast du schon?“ (Figma, Logo, noch nichts) fällt „Weiß ich nicht, empfiehl mir was“ weg; diese Option gibt es nur, wo eine Empfehlung die Frage beantworten kann | OK (Tom) | Subagent |
| B1788 | Weiterarbeiten nur mit Richtung | Der Knopf „Daran weiterarbeiten“ fällt weg: fertigen Knoten anklicken und in den Chat schreiben, was sich ändern soll; über dem Eingabefeld steht sichtbar, welcher Stand im Kontext ist (z. B. Logo „Bogen-T“); ohne Richtung fragt der Agent mit Frage und Chips nach, statt eine Runde zu bauen | OK (Tom) | Subagent |
| B1789 | Erledigter Kommentar-Pin taucht wieder auf | Tom (Tomflix, Logo): der Kommentar „irgendwie ist das T so langweilig“ wurde mit einer neuen Runde beantwortet und „Bogen-T“ übernommen, trotzdem steht Pin 1 wieder auf dem Logo; ein beantworteter Kommentar zeigt keinen Pin mehr | Neu (Tom 16.12.), Fehler | Subagent |
| B1790 | Kommentare sammeln, gemeinsam senden | Ein Kommentar ist erst ein Entwurf mit Pin (änder- und löschbar), der Agent baut noch nichts; der Senden-Knopf des Chats schickt alle Entwürfe plus Eingabetext in einer Nachricht und heißt dann z. B. „3 Kommentare senden“; mit Entwürfen darf das Eingabefeld leer sein | OK (Tom) | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

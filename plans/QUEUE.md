# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1781 | Fragen: Mehrfachwahl nur bei vereinbaren Antworten | Bei „Wer soll die Seite nutzen?“ war Mehrfachwahl an, obwohl „Nur ich selbst“ die anderen ausschließt (und zwei Antworten „Empfehlung“ trugen); Fragen mit sich ausschließenden Antworten werden Einfachwahl, oder die Optionen werden so formuliert, dass sie kombinierbar sind | Neu (Tom 16.12.), nach seinem Test | Subagent |
| B1782 | Eigene Antwort als letzte Option | „Eigene Antwort“ steht immer ganz unten, direkt über ihrem Textfeld (heute steht „Weiß ich nicht, empfiehl mir was“ dazwischen); „Weiß ich nicht“ schließt bei Mehrfachwahl die anderen Antworten aus | Neu (Tom 16.12.), nach seinem Test | Subagent |
| B1783 | Chip-Klick sendet sofort | Ein Klick auf einen Antwort-Chip (auch „Nichts davon“) schickt die Nachricht direkt an den Agenten, statt nur das Eingabefeld zu füllen | Neu (Tom 16.12.), nach seinem Test | Subagent |
| B1784 | Studio-Aktionen im Chat abgesetzt | Nachrichten, die Studio bei einer Aktion schreibt („Richtung … übernommen“, „Daran weiterarbeiten …“), stehen als schmale graue Zeile in der Mitte statt als eigene Sprechblase; was Tom tippt oder per Chip schickt, bleibt Sprechblase | OK (Tom) | Subagent |
| B1785 | Leere Fläche nach Klick auf früheren Schritt | Tom (Tomflix, test-1): während „Abstände“ lief, Klick auf „Farben“ im Explorer: Kopfzeile zeigt „Tomflix / Farben“, die Fläche bleibt leer (Zoom 77 %). Suspect: Ansicht bleibt an der Stelle von Abstände stehen oder Farbens Aktuell wird nicht gezeichnet; der B1780-Lauf prüfte den Klick nur mit fertigem Farben und laufendem Schrift. Ziel: Klick zeigt Farbens Aktuell, eingepasst | Neu (Tom 16.12.), Fehler | Subagent |
| B1786 | Kein „Weiß ich nicht“ bei der Startfrage | Bei „Was hast du schon?“ (Figma, Logo, noch nichts) fällt „Weiß ich nicht, empfiehl mir was“ weg; diese Option gibt es nur, wo eine Empfehlung die Frage beantworten kann | OK (Tom) | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

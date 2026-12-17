# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1793 | Projektwechsel lädt altes Produkt | Tom (17.12.): Wechsel von test-1 zu test-2, links steht „test-2“, aber Explorer und Leinwand zeigen weiter Tomflix aus test-1 (Logo Bogen-T); nach einem Projektwechsel zeigt Studio nur Produkte des neuen Projekts | Neu (Tom 17.12.), Fehler | Subagent |
| B1794 | Keine Empfehlung bei Tatsachenfragen | Tom (17.12.): „Was hast du schon?“ markiert „Noch nichts“ als Empfehlung; eine Frage nach Tatsachen (was es gibt, wer du bist) bekommt keine Empfehlung, nur Fragen nach Geschmack oder Entscheidung; dazu die Antwort „Eine bestehende Website“ (wie Logo und Figma: startet vorerst ohne Vorlage, der Fall selbst kommt später) | Neu (Tom 17.12.) | Subagent |
| B1795 | Hell/dunkel: „Beides“ fehlt | Tom (17.12.): „Soll die Seite hell oder dunkel sein?“ bietet nur Dunkel/Hell; „Beides“ (hell und dunkel, Umschalter) fehlt; dazu fehlte dort „Eigene Antwort“, die laut B1782 immer am Ende steht: prüfen, ob die Frage ohne freeText kam | Neu (Tom 17.12.) | Subagent |
| B1796 | Ecken von Knopf und Karte unabhängig | Tom (17.12., Tomflix Abstände): „Buttons voll rund, Karten eckiger“ ging nicht, weil Studio die Rundungen nur steigend erlaubt (klein ≤ Knopf ≤ Karte, höchstens 32 px); jede Rolle bekommt ihre eigene Rundung, Knopf auch ganz rund (Pille), ohne Reihenfolge | Neu (Tom 17.12.), Fehler | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

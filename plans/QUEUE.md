# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1793 | Projektwechsel lädt altes Produkt | Tom (17.12.): Wechsel von test-1 zu test-2, links steht „test-2“, aber Explorer und Leinwand zeigen weiter Tomflix aus test-1 (Logo Bogen-T); nach einem Projektwechsel zeigt Studio nur Produkte des neuen Projekts | Neu (Tom 17.12.), Fehler | Subagent |
| B1794 | Keine Empfehlung bei Tatsachenfragen | Tom (17.12.): „Was hast du schon?“ markiert „Noch nichts“ als Empfehlung; eine Frage nach Tatsachen (was es gibt, wer du bist) bekommt keine Empfehlung, nur Fragen nach Geschmack oder Entscheidung; dazu die Antwort „Eine bestehende Website“ (wie Logo und Figma: startet vorerst ohne Vorlage, der Fall selbst kommt später) | Neu (Tom 17.12.) | Subagent |
| B1795 | Hell/dunkel: „Beides“ fehlt | Tom (17.12.): „Soll die Seite hell oder dunkel sein?“ bietet nur Dunkel/Hell; „Beides“ (hell und dunkel, Umschalter) fehlt; dazu fehlte dort „Eigene Antwort“, die laut B1782 immer am Ende steht: prüfen, ob die Frage ohne freeText kam | Neu (Tom 17.12.) | Subagent |
| B1796 | Keine Geschmacksregeln in Studio-Prüfungen | Tom (17.12.): nicht nur den Rundungs-Fall lösen (der Schritt wird eh umgebaut); allgemein: eine Prüfung lehnt nur ab, was nicht darstellbar ist (fehlender Wert, kaputte Einheit), nie eine Reihenfolge, Obergrenze oder Kopplung, die niemand verlangt hat; Anlass: „Buttons voll rund, Karten eckiger“ scheiterte an erfundener Reihenfolge der Rundungen | Neu (Tom 17.12.), Fehler | Subagent |
| B1797 | Startseite ohne festen Abschnitts-Katalog | Tom (17.12.): die 8 festen Abschnitts-Typen (je 2–3 Layouts, eine Vorlage) machen jedes Produkt gleich, Tomflix sah aus wie der Zahnpasta-Test; der Agent baut die Abschnitte, die die Seite braucht; Prüffall fifa.gg-Startseite (schwebender Pillen-Kopf, Pille mit Matchliste, Karussell mit Kurz-News, Competition-Karten mit Matches, Latest News, Competition mit Twitch-Stream, Fuß) | Neu (Tom 17.12.), nach dem Härten des Ablaufs | Subagent |
| B1798 | Kommentar auf Mobil landet auf Desktop | Tom (17.12., Startseite Runde 1 Produkte): Kommentar im Mobil-Rahmen einer Variante gesetzt, die Nadel erscheint im Desktop-Rahmen derselben Variante; eine Nadel bleibt im Rahmen, in dem sie gesetzt wurde | Neu (Tom 17.12.), Fehler | Subagent |
| B1799 | Reihe bis an den Bildschirmrand | Tom (17.12., Mobil Produkte): die waagerechte Reihe wird vom Innenabstand des Abschnitts abgeschnitten statt vom Bildschirm; sie läuft bis an den Rand, das erste Element bündig mit dem Inhalt; der Agent konnte den Wunsch nicht umsetzen („legt Studio selbst fest“), ein weiterer Fall für B1797 | Neu (Tom 17.12.), Fehler | Subagent |
| B1800 | Weitere Seiten nach der Startseite | Tom (17.12.): nach „Die Startseite ist fertig.“ fragte er nach der Bibliotheksseite, der Agent lehnte ab („gehört nicht zum geführten Start“); nach der Startseite kann man jede weitere Seite im Chat anfragen, gebaut Abschnitt für Abschnitt wie die Startseite | Neu (Tom 17.12.) | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

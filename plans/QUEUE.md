# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1804 | Erbt vom SDK, mit SDK-Regelwerk | Tom (17.12., Q1): wie in v1/v2 wählt man beim Anlegen „Erbt vom SDK“ oder „Eigenständig“; Bauteile zeigen „geerbt“ oder „überschrieben“, Überschreiben verlangt eine Begründung; mit SDK-Basis gilt das SDK-Regelwerk, ohne Basis nicht; hier die Theming-Regeln (Surface vs. Tint, Stufen, Namen, Kontrast), die Markup-Regeln (nachgemalter Button, SDK-Host, Nachbauten) kommen mit B1797; nur Agent-Anweisung plus schlanke Prüfung der fertigen Seite, kein Ready | Neu (Tom 17.12., Q1–Q3), mit C5 (Bauteil-Übersicht), nach C4 | Subagent |
| B1797 | Startseite ohne festen Abschnitts-Katalog | Tom (17.12.): die 8 festen Abschnitts-Typen (je 2–3 Layouts, eine Vorlage) machen jedes Produkt gleich, Tomflix sah aus wie der Zahnpasta-Test; der Agent baut die Abschnitte, die die Seite braucht; Prüffall fifa.gg-Startseite (schwebender Pillen-Kopf, Pille mit Matchliste, Karussell mit Kurz-News, Competition-Karten mit Matches, Latest News, Competition mit Twitch-Stream, Fuß) | Neu (Tom 17.12.), nach dem Härten des Ablaufs | Subagent |
| B1799 | Reihe bis an den Bildschirmrand | Tom (17.12., Mobil Produkte): die waagerechte Reihe wird vom Innenabstand des Abschnitts abgeschnitten statt vom Bildschirm; sie läuft bis an den Rand, das erste Element bündig mit dem Inhalt; der Agent konnte den Wunsch nicht umsetzen („legt Studio selbst fest“), ein weiterer Fall für B1797 | Neu (Tom 17.12.), Fehler, nach den Flows mit B1797 | Subagent |
| B1800 | Weitere Seiten nach der Startseite | Tom (17.12.): nach „Die Startseite ist fertig.“ fragte er nach der Bibliotheksseite, der Agent lehnte ab („gehört nicht zum geführten Start“); nach der Startseite kann man jede weitere Seite im Chat anfragen, gebaut Abschnitt für Abschnitt wie die Startseite | Neu (Tom 17.12.) | Subagent |
| B1801 | Assets: Platzhalter und echte Bilder | Tom (17.12., schon früher angesprochen): Tomflix gestalten braucht Bilder (Cover, Poster, Stream-Bilder); die Seite nutzt Platzhalter, bis echte da sind, mit der Trennung echt vs. Platzhalter/Dummy wie in Studio v2; man sieht, was was ist, und tauscht einen Platzhalter gegen ein echtes Bild | Neu (Tom 17.12.), nach den Flows mit B1797 | Subagent |
| B1802 | Dummy-Daten für Server-Inhalte | Tom (17.12.): Inhalte, die später vom Server kommen (Matchlisten, News, Titel der Bibliothek), sind im Design Platzhalter-Daten, mit dem Dummy-Daten-System wie in Studio v2: als Server-Daten markiert, später gegen echte austauschbar, nie als fester Text | Neu (Tom 17.12.), nach den Flows mit B1797/B1801 | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

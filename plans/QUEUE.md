# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1770 | Agent-Status im Chat | Statt nur „Agent schreibt …“ zeigt der Chat, was der Agent gerade tut (z. B. liest Briefing, schreibt Farbvorschläge), aus den Tool-Schritten des Streams | offen | Subagent |
| B1771 | Kommentar schreiben | Im Kommentar-Modus öffnet der Pin ein Textfeld; der Kommentar wird gespeichert und geht an den Agenten, der mit einer neuen Runde antwortet (Plan: Comments) | offen | Subagent |
| B1772 | Pin hängt am Frame | Ein Kommentar-Pin gehört zu seinem Frame und seiner Runde; eine neue Runde übernimmt ihn nicht an derselben Stelle. Suspect: Pin in Leinwand-Koordinaten statt am Frame | mit B1771 | Subagent |
| B1773 | Kontext je Schritt frisch | Jeder Schritt startet einen frischen Agenten; er liest nur Briefing und übernommene Foundations aus dem Produktordner (wie Handoff/Resume), statt einen Prozess über alle Schritte wachsen zu lassen | OK (Tom) | Subagent |
| B1774 | „Gefällt mir alles nicht“ weg | Die Kachel auf der Leinwand entfällt; Ablehnen geht im Chat, darüber 2-4 Antwort-Chips, die der Agent je Runde schreibt; Klick füllt nur das Feld | OK (Tom) | Subagent |
| B1775 | Nach Übernehmen nur Aktuell | Nach dem Übernehmen zeigt die Leinwand nur das Übernommene; Runden bleiben als Dateien, der Agent kann darauf zurückgreifen | OK (Tom) | Subagent |
| B1776 | Leinwand-Abstände beim Zoomen | Namen, Empfehlung und Rundentitel überlappen bei kleinem Zoom Frames und einander, eine aufgeklappte Runde schiebt nichts nach unten; Abstände rechnen die festen Label-Höhen je Zoom ein. Suspect: Layout in Leinwand-Pixeln, Labels fest (ec9e015de3). Canvas-Logik von Studio v1 (apps/ethlete-studio) als Vorlage prüfen (Tom) | offen | Subagent |
| B1777 | Studio merkt sich den Stand | Projekt, Produkt, Schritt und Zoom überstehen Reload und Neustart | offen | Subagent |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

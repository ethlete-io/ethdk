# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1283 | Studio v2 MVP: Flow 01 | Die neue App `apps/studio-v2` spielt Flow 01 (anlegen, 3 Richtungen, Notiz, neue Runde, wählen, mergen) für tomflix (Farben, Filmkarte, Kopfleiste) und Farn durch, live gerendert über `@oxc-angular/vite`, mit Toms Look und der Fortschrittsanzeige des Agenten; ein e2e mit Fake-Agent belegt es, und Tom bestätigt es selbst. | Plan plans/studio-v2/plan.md. Gebaut, wartet auf Toms Durchgang: (1) (2) (3) (4) (5) (6) (7) (8) (9b) (10) (14) (16) (17) (18) (19) (21) (22) (23) (24) (26) (28) (29) (30) (34) (38) (42) (50) (53) (59) (63c) (68); Einzelheiten in git (volle Zeile bis 3cdf842626). Offene Unterpunkte sind eigene Zeilen B1592–B1596 (Tom 13.12.). Push: Gate 1 grün, 1d00fb6fb6 gepusht, CI rot (Flow 01 einmal /api/design 500, Suspect, Opus-Slice); Gate 2 auf f52308b08d wartet. | Builder |
| B1582 | Zeichnungen mit Tailwind | Zeichnungen nutzen immer Tailwind-Klassen, auch in Produkten ohne Tailwind; eigenes CSS nur, wo Utilities nicht reichen. Das Theme (Farben, Abstände, Radien, Schrift) kommt aus den gemergten Grundlagen, erzwungene Zustände (hover, focus-visible, active) gehen auch über Utility-Varianten, und ein Check meldet feste Werte statt Tokens. | Tom 12.12. (Q1): „generell tailwind no matter what, css on top“; ein Produkt ohne Tailwind wandelt beim Umsetzen. Nach B1283. Bite: neue Richtung in tomflix nutzt Utilities, hover-Variante greift im erzwungenen Zustand, Check meldet `bg-[#123456]`. | Builder |
| B1592 | Neustart mit --process prüft den Resume nicht | Nach `agent-sessions restart <name> --process` prüft das Werkzeug, dass die neue Sitzung den Handoff wirklich fortsetzt, statt den Designer stumm zu verlieren. | Aus B1283 (12). Teil 2 zurückgenommen b6c76f732d (CI rot, Run 48901816178); Spur: auf CI restart.log und capture-pane beim Fehlschlag ausgeben. | Builder |
| B1593 | Container-Ansicht einer Komponenten-Richtung | Eine Komponenten-Skizze ohne Seite zeigt ihre Richtung in Container-Breiten statt im Bildschirmrahmen. | Aus B1283 (35b), Teil 1 dfbbac9876. Builder-Prüfung 13.12.: offen, mittlere Sicherheit; erst auf HEAD nachstellen. | Builder |
| B1594 | Schritt „zeichnet“ verschwindet zu früh | „zeichnet X“ steht, bis die Richtungsdatei geschrieben ist, nicht nur bis die Beschreibung da ist. | Aus B1283 (36). Bite: Flow-01-Assertion, „zeichnet“ steht bis die Datei da ist. | Builder |
| B1595 | Erzwungenes hover wirkt nicht neben SDK-Badge | Der Schalter „interaction“ auf hover wirkt in jeder Richtung, auch wenn sie ein SDK-Teil mit eigener `:hover`-Regel importiert. | Aus B1283 (40), Toms Shot 12.12. tomflix-b1283b components/poster-card Runde 3, Richtung g (importiert `BadgeComponent`). Suspect: SDK-CSS in `@layer` auf der Seite. | Builder |
| B1596 | Mergen friert Studio ein | Der Klick auf „Mergen“ blockiert die Oberfläche nicht und gibt sofort Rückmeldung. | Aus B1283 (41), Toms Shot 12.12. (poster-card g, Runde 3). Perf-Jagd: Messung vorher/nachher. | Builder |

## Geparkt

Nach Toms OK (10.12.) über dem Limit von 15; der Builder nimmt sie in dieser Reihenfolge nach den offenen Zeilen.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1597 | Zellen laden in Schleife / Logo blinkt petrol | Wiederholtes Neuladen einer Richtung (vite-500) und das petrol aufblinkende Logo sind aufgeklärt. | Aus B1283 (13 Teil B) und (20): headless nicht nachstellbar; wartet auf ein Auftreten im Ansichts-Log (21) in Toms Studio. | Builder |

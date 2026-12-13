# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1610 | Akzent-Wahl hält nicht | In der Ansicht eines gemergten Teils färbt die Wahl „Akzent“ (z. B. `accent`) jede Zelle dauerhaft im gewählten Akzent; heute ändert sich die Farbe nur für einen Frame, dann ist wieder alles schwarz. | Toms Testlauf tomflix-1214, 14.12. (sdk components/radio-group, Oberfläche „Wie in der Zelle“). Bite: e2e wählt `accent`, Farbe des gewählten Radios nach 1 s noch im Akzent; Shot auf einer Kopie. | Builder |
| B1611 | Scrollable in der Zelle: horizontal scrollt nicht | Eine Zelle verhält sich wie die Komponente in der App: ein horizontaler Scrollable lässt sich in der Zelle horizontal scrollen (Mausrad mit Shift, Trackpad, Ziehen der Leiste), ein vertikaler vertikal. | Toms Testlauf tomflix-1214, 14.12. (sdk components/scrollable, Fälle end-button/horizontal-start scrollen nicht, vertical-start schon). Annahme: Zellen sind live und bedienbar, also ist das fehlende horizontale Scrollen der Fehler; wartet auf Toms Antwort Q1. Bite: e2e scrollt horizontal-start per Rad/Trackpad, scrollLeft > 0; rot vorher/grün nachher; Shot auf Kopie. | Builder |

# Backlog

Arbeit für den Builder, wenn kein Plan-Schritt und keine Zeile in [QUEUE.md](QUEUE.md) offen ist (Tom 07.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1615 | Oberflächen-Wahl ohne Theme-Teil zeichnet hell | Die Wahl „Oberfläche“ in der Ansicht eines gemergten Teils zeichnet die Zelle in der gewählten Oberfläche, auch wenn der Name nur in der Produkt-Konfiguration steht und kein Theme-Teil ihn registriert (wie B1610 für den Akzent). Auch die Fall-Zellen eines Grundlagen-Teils: foundations/logo zeigt seine Fälle (16–128 px) auf Weiß, obwohl tomflix nur dunkle Oberflächen hat (`themes.surface: dark…`); das helle Logo ist dort unsichtbar (Toms Testlauf 14.12.). Eine Zelle nimmt die erste Oberfläche des Produkts, nie ein Studio-Weiß. | Builder-Befund bei B1610, 14.12. (tomflix-1214). Bite: e2e wählt eine nur konfigurierte dunkle Oberfläche, Zellhintergrund dunkel; rot vorher/grün nachher; Shot auf Kopie. | Builder |
| B1622 | SDK-Grundlagen fehlen in der Navigation | Jedes SDK-Board erscheint in der SDK-Navigation, auch ohne `grid` (foundations/colors, elevation u. a., ~30 Stück). | Builder-Befund bei B1612, 14.12. Bite: e2e, Navigation listet foundations/colors und öffnet es ohne Fehler; rot vorher/grün nachher; Shot auf Kopie. | Builder |
| B1625 | lookup nennt keine Inputs | `lookup` nennt zu einer SDK-Komponente ihre Inputs mit erlaubten Werten (z. B. Button `variant: filled, outline, tonal, transparent`, `size: xs–xl`), damit der Designer nicht im SDK-Bundle sucht. | Toms Testlauf tomflix-1214, 14.12.: der Designer grepte `node_modules/@ethlete/components/fesm2022` nach Button-Varianten. Bite: Spec, lookup button listet variant und size mit Werten; rot vorher/grün nachher. | Builder |
| B1616 | Ein-Frame-Blitz beim Neuaufbau einer Zelle | Wird eine Zelle neu aufgebaut (Wahl von Oberfläche/Akzent u. Ä.), zeigt sie keinen Frame mit Studio-Chrome oder Standardfarben. | Builder-Befund bei B1610, 14.12. Bite: e2e nimmt Frames beim Wechsel auf, kein Frame mit Fallback-Farbe; rot vorher/grün nachher; Shot auf Kopie. | Builder |

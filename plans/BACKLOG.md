# Backlog

Arbeit für den Builder, wenn kein Plan-Schritt und keine Zeile in [QUEUE.md](QUEUE.md) offen ist (Tom 07.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1622 | SDK-Grundlagen fehlen in der Navigation | Jedes SDK-Board erscheint in der SDK-Navigation, auch ohne `grid` (foundations/colors, elevation u. a., ~30 Stück). | Builder-Befund bei B1612, 14.12. Bite: e2e, Navigation listet foundations/colors und öffnet es ohne Fehler; rot vorher/grün nachher; Shot auf Kopie. | Builder |
| B1625 | lookup nennt keine Inputs | `lookup` nennt zu einer SDK-Komponente ihre Inputs mit erlaubten Werten (z. B. Button `variant: filled, outline, tonal, transparent`, `size: xs–xl`), damit der Designer nicht im SDK-Bundle sucht. | Toms Testlauf tomflix-1214, 14.12.: der Designer grepte `node_modules/@ethlete/components/fesm2022` nach Button-Varianten. Bite: Spec, lookup button listet variant und size mit Werten; rot vorher/grün nachher. | Builder |
| B1616 | Ein-Frame-Blitz beim Neuaufbau einer Zelle | Wird eine Zelle neu aufgebaut (Wahl von Oberfläche/Akzent u. Ä.), zeigt sie keinen Frame mit Studio-Chrome oder Standardfarben. | Builder-Befund bei B1610, 14.12. Bite: e2e nimmt Frames beim Wechsel auf, kein Frame mit Fallback-Farbe; rot vorher/grün nachher; Shot auf Kopie. | Builder |

# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)); Füllarbeit steht in [BACKLOG.md](BACKLOG.md). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht die Doc-Sitzung, sobald CI auf dem Push grün ist. Sind Warteschlange und Backlog leer, macht Tom einen neuen Testlauf auf einem frischen tomflix (Tom 13.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1746 | Studio v2 aus CI nehmen | Job `studio-v2-flows` in `.github/workflows/ci.yml` und seine Einträge in `needs` streichen; die ungespeicherten B1730-Dateien verwerfen (`apps/studio-v2/**`, `.changeset/b1730-drawing-round-hides-pick-and-notes.md`). `apps/studio-v2` selbst bleibt bis v3 Teil 1 kann ([Plan](studio-v3/plan.md)). | Tom 16.12. (v2 wird nicht weiterentwickelt) | Builder |

Geparkt:

- B1696c GitHub-403 trotz freiem Budget: beim nächsten 403 `gh api rate_limit` je Minute und `ps` der gh-Prozesse loggen, dann Verbraucher senken. Wartet auf den nächsten 403. Suspect: anderer gh-Nutzer (Schleife in Agent-Skripten oder parallele Sitzung).

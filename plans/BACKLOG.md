# Backlog

Arbeit für den Builder, wenn kein Plan-Schritt und keine Zeile in [QUEUE.md](QUEUE.md) offen ist (Tom 07.12.).

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1261 | Query nach Token-Refresh sendet altes Token | Eine sichere Query, die auf einen laufenden Token-Refresh wartet, sendet nach dessen Antwort das neue Token; ein query-Szenario-Test belegt die Reihenfolge. | Wartet auf das Ende von S2/S3 (Plan-Schritte offen). Fund fifagg 06.12. (@ethlete/query 6.0.0-next.65, Playwright-Trace): Refresh-Antwort 18,916, um 18,927 gehen pending-actions, notifications ×3, tappp/account mit dem Start-Token raus, erst 18,990 mit dem neuen. Suspect: bearer-auth-provider.ts:669 setzt die Tokens in einem `effect` (setupBearerQueryRegistry), der Wartende läuft über `toObservable(query.isAlive)` (secure-query-execute-factory.ts:281), ein zweiter Effect; nichts ordnet beide. Fix-Ideen: Tokens synchron beim Eintreffen der Antwort setzen, oder auf `accessToken !== tokenAtWait` warten. Kein Nutzer-Schaden (altes Token noch 4 min gültig), macht e2e-Prüfungen flaky. | Builder |

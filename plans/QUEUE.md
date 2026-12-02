# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1101 | Zurück-Button im Scrollbereich bei Bruch-DPR auf fifa.gg | Auf fifa.gg prod (DPR 1,25, Viewport 2023,2 px) scrollt der Zurück-Button der Hero-Short-News-Karte zur vorherigen Karte. | Gebaut 299ac6d412 (Biss: Core-Szenario DPR 1,25 rot ohne Fix). fifagg-Shots ohne Regression, aber das Mock-Layout trifft die Kante nicht. Released in components next.110 / core next.83 (01.12.); fifagg hebt in einem MR auf `next` und schickt `snf2.mjs` lokal bei DPR 1,25. Wartet auf Toms fifagg-Release `next` → `master`, dann prüft fifagg prod mit `snf2.mjs`; das schließt die Zeile. | Doc |
| B1000 | CI (Next) wieder grün | CI (Next) auf `next` ist grün, die vier Design-Specs laufen in CI durch: `denied-class.spec` (fails design check), `warm-vitest.spec` (spätere Checks im selben vitest; Umschreiben mit gleicher mtime), `unchanged-states.spec` (Edit-Sketch alt gegen neu). | Lauf 46774909793 (02.12., c751101be6) rot: (1) cdk-classes-list-Snapshot, Fix 2f427658a7; (2) Timetrack e2e stand-in-auto, 2 h2 „Pdf export“: Cause 57f840917e öffnet den Dialog im Klick, während die Scheduler-Fläche noch ausblendet; kein SDK-Fehler, Test-Fix ce02fe20f3 (Biss 8/8 rot mit, 8/8 grün ohne 57f840917e). (3) Studio e2e 4/10 über dem Budget (5m27s bei 5m): Cause 3 Fälle ohne CI-Gewicht (je Median ~3 s statt 95/52/35 s), Gewichte neu in 3e9ed9368f (vorhergesagt max. Shard ~4,5 min). Alle drei Fixes gehen in einem Push mit `--fixes-red`; nächster Schritt: der CI-Lauf danach. Ziel bleiben zwei grüne Läufe ohne Rerun; Rust audit RUSTSEC-2026-0620 per Ignore-Zeile (Tom OK 30.11.). Ältere Flakes (canvas „Shift+1 and Fit“, `/__design/sketches` 60 s) stehen im Git-Verlauf dieser Datei. | Builder |
| B1022 | pages/sketches ohne CLIPPED und ohne offenes Ready | `design check --part pages/sketches` meldet kein CLIPPED am Fokusrahmen in shell-main und kein READY UNCOMMITTED für shell-system-picker. | r12 01.12. (75b707a28d Merge screen-toggle-per-state: eine Zeile und ein Schalter je geändertem Zustand wie die App): ACTION-FAILED 34 → 16, keine „Ganze Ansicht zeigen“ mehr; Rest 8 Klick-Timeouts außerhalb des Viewports, 2 comments-draft, 5 merge-confirm, 1 sketch-only-points-open (alle Action-Checker); CLIPPED 0; READY UNCOMMITTED components/comment-flow bleibt (Check rät `design ready components/comment-flow`), ready.json- und Kommentar-Reste committet. Bericht `.claude/handoffs/agent-results/b1022-r12-result.md`. Davor r11 01.12. (ceb00a0a06 Merge action-declarations, e8da1abfc5 Changeset): Cause B1028 c953852bdb `actionOwnersOf` deckte falsche Seiten-Deklarationen auf; danach CLIPPED 0, READY UNCOMMITTED 0, ACTION-FAILED 312 → 34 (18 „Ganze Ansicht zeigen“ wartet auf Design-Entscheid Doc; 8 Klick-Timeouts außerhalb des Viewports, 2 comments-draft, 5 merge-confirm, 1 sketch-only-points-open = Action-Checker); pages/system weiter 30, eigene Triage. Bericht `.claude/handoffs/agent-results/b1022-r11-result.md`. Vorher: e6d72302fd: Ringe innerhalb der Titelleiste; READY UNCOMMITTED erledigt (18f79285c9). Offen: pages/sketches danach 308 ACTION-FAILED (vorher 1), Ursache klären (Suspect: B1028-Harness-Änderung); `sketch check` endet mit ROUND-NOT-READY. Aus B1035: `compare --product studio pages/system` meldet 30 verfehlte Aktionen, gehört zur selben Aktionsprüfung. | Builder |
| B1107 | Windows-Bundle von ethlete-studio ohne Rerun grün | Der Job „release-apps / Bundle ethlete-studio (windows-latest)“ läuft auf `next` grün durch, ohne Rerun. | Wartet auf Wiederholung des Hash- oder Runner-Fehlers. Fund Builder 01.12.: CI 46685339373 (f1a06963a2), Versuch 1 und 2 rot („failed to bundle project: hash mismatch of downloaded file“ beim Download von nsis-3.11.zip), Versuch 3 grün (Job 142811368103; der Lauf zeigt trotzdem „failure“). Studio baut mit `@tauri-apps/cli-cef@3.0.0-alpha.27`, nicht mit cli 2.12.4 (die pinnt nsis-3.13). Der Bundler versucht keinen zweiten Download. Suspect: fehlerhafte Antwort von GitHub beim Download. Nächster Schritt bei Wiederholung: NSIS vor dem Bundle mit Retries nach `%LOCALAPPDATA%\tauri` laden (app-releases-Skill zuerst). Zweiter Fund 01.12.: CI 46704412452 (e74c8e7069, Release-PR #3219), „Bundle ethlete-studio (macos-latest)“ abgebrochen: „The job was not acquired by Runner of type hosted even after multiple attempts“ (macOS-arm64-Kapazität), heute der zweite solche Abbruch; `apps-release` übersprungen, Release `ethlete-studio@0.2.0-next.45` blieb Entwurf mit 4 von 5 Bundles. Rerun `--failed` (Versuch 2) gestartet. Dritter Abbruch 01.12.: CI 46721372173 (508555eeba), „ci-apps / WebKit design event stream“ abgebrochen, Runner nicht erhalten (macOS-Kapazität); Rerun `--failed` gestartet. | Builder |
| B1112 | `yarn design` baut ohne Nx Cloud | Der Build-Schritt von `yarn design` (package.json:22, `nx build studio`) läuft mit `NX_NO_CLOUD=true` und meldet keine „Nx Cloud Problems“ mehr; gleich für jedes Skript in package.json, das `nx` aufruft. Beweis: Lauf von `yarn design ...` ohne Nx-Cloud-Ausgabe. | Fund Builder 01.12. aus B1104: das „Request failed with status code 400“ bei B1078 kam aus „Nx Cloud Problems“ im Build (`/tmp/b1078-shot.log:16`); das Skript setzt `NX_NO_CLOUD` nicht. | Builder |
| B1120 | Kommentar-Entwurfskarte skaliert beim Zoom | Die Entwurfskarte eines Kommentars in der Sketch-Ansicht skaliert während eines Zooms nicht mit dem Inhalt, wie die Marken nach 643580fd5c; allgemein für jedes Projekt. Beweis: Biss (Frame-Folge während des Zooms: Karte bleibt gleich groß; rot ohne Fix) + Shot mitten im Zoom. | Fund Builder 02.12. bei B1100. | Builder |
| B1121 | `codex-limit` sieht ein volles 5-h-Fenster vor dem Lauf | `codex-limit.mjs` meldet „exhausted“, bevor ein Codex-Lauf am 5-h-Limit abbricht; der Builder startet dann keinen Codex-Lauf. Beweis: Biss (Spec mit der echten Ausgabe des Laufs; rot ohne Fix). | Fund Builder 02.12.: B1110-Codex-Lauf brach nach 2m38s mit „Your workspace is out of credits. Ask your workspace owner to refill in order to continue.“ ab, `codex-limit` sagte davor „week 85% left, verdict ok“ (ohne 5-h-Zeile). Tom 02.12.: keine leeren Credits, nur das 5-h-Limit; um 00:45 meldet `codex-limit` „5h 0% left, resets 03:34, verdict exhausted“. Suspect: `codex-limit` las vor dem Lauf kein 5-h-Fenster. Codex wieder frei ab 03:34. | Builder |
| B1123 | Shard 10 bleibt unter dem Zeitbudget | Studio e2e Shard 10 läuft in CI mit Abstand unter 5 min. | Fund Builder 02.12.: `frame-load-failed.e2e.mjs` läuft allein auf einem Shard, 193 s → 269 s (Shard-10-Wand 284 s von 300 s). Suspect: der Fall selbst wurde langsamer; nächster Schritt: Phasenzeiten des Falls messen. | Builder |
| B1124 | Fortgesetzter Codex-Lauf in der Statuszeile | Ein mit `codex-agent.mjs --resume` fortgesetzter Codex-Lauf steht in der Statuszeile der startenden Session, wie ein neuer Lauf. Beweis: Biss (rot ohne Fix) + Shot der Builder-Statuszeile während eines Resume-Laufs. | Fund Tom 02.12.: Codex lief (Resume B1112, Builder-Task b1mbn1yz2 ab 09:42), die Builder-Statuszeile zeigte ihn nicht. In `/tmp/codex-agent` liegt kein Log und kein `.run.json` nach 09:38 (letzter Index 08-38-03, beendet). Suspect: der Resume-Lauf schreibt seinen Index nicht dorthin, wo das Mod `codex-runs` sucht (`register.tsx:36`, `$TMPDIR/codex-agent` und `/tmp/codex-agent`). Verwandt: geparkte B1082. | Builder |

Geparkt: B676 Frame-Präsentation je Schicht (Spec-Blatt, Zoom-Sprung, Layout): Studio-Teil des Komponenten-Blatts reverted, Patch `.claude/handoffs/b676-sheet/studio-part.patch` plus `untracked/`; wartet auf Tom (Entscheidung Zoom 25.11.: Beschriftungen skalieren mit).

Geparkt: B768 Kalte Sketch-Ansicht, slow-run-Worker-Speicher: Warmer Reload nicht nachgestellt; offen kalter Start (Mac 12,9-24,6 s) und Worker-Wachstum 861 → 1205 MB; wartet auf Mac-Lauf nach B894.

Geparkt: B687 Automatischer Kunden-Vorlauf (26.11.): `yarn client-run --if-due` gebaut (3d3e0fb8c0); wartet auf Toms nächtliche Cron-Zeile und auf den Doc-Aufruf vor Tomflix-Läufen.
Geparkt: B713 Timetrack-Absturz 24.11.: nicht wieder aufgetreten (Fernarbeit 2ae1055b6 gebaut); wartet auf einen neuen Absturz mit Zeitpunkt.

Geparkt: B855/B856 Tools-Specs unter Last (27.11.): nicht nachgestellt; wartet auf das Log eines echten roten Laufs.

Geparkt: B893 Timetrack: Worktrees in ihrer Projekt-Spalte (2cdfbe8aa1, 567b36ec44 gebaut): wartet auf ein Timetrack-Release für den Live-Beweis.

Geparkt: B909 cli shot-store-reads.spec Timeout (CI Next 46003288890, 27.11.): nicht nachgestellt (75b99d3e17 verkleinert das Bild); wacht beim nächsten Rot auf.

Geparkt: B932 `@ethlete/bracket` als veraltet markieren (`npm deprecate @ethlete/bracket "Use @ethlete/components/bracket"`): Tom 28.11. ok; `@ethlete/components@1.0.0-next.111` hat `/bracket` (01.12.); wartet auf Toms npm-Login (`npm whoami`: 401), dann führt Doc den Befehl aus.

Geparkt: B955 Offene-Punkte-Prüfung schneller (ce88042a7d, 0cb6b2a082): offen nur die Neumessung (Ziel settle-slow < 15 s), nicht belegt; siehe B954.

Geparkt: B816 Tempo-Plan Paket 3: die Nacht (`plans/repo/process-speed-plan-2026-11-26.md`): Beweis ≥2 Subagenten über die halbe Nacht offen (b816-night-evidence.md).

Geparkt: B876 `et update` hebt jedes genannte Paket (29.11.): nicht nachgestellt; einziger Pfad ist ein scheiternder agent-rules-Lookup; wartet auf Wiederauftreten mit Befehlszeile und Ausgabe, Spec `~/.cache/claude-tmp/b876-spec-copy.ts`.
Geparkt: B914 sketch-stylesheets.spec stabil (29.11.): nicht nachgestellt, Suspect 5-s-Timeout der serveAcme-Fälle; wartet auf ein Rot mit Phasenzeiten (seit 5a5f7363e0).
Geparkt: B954 Slow-Check kalt nicht langsamer (14fa3f1d8b, 29.11.): offen die Neumessung auf tank bei Last < 4 (rack: kalt 123 s, warm 66 s); wartet auf B958.

Geparkt: B922 release:smoke meldet immer ein Ergebnis (29.11.): (a), (c) erledigt (4678100cd8); offen (b) „sketch fixture check failed: pages/system/a“, Suspect transient; wartet auf Wiederauftreten mit Log.
Geparkt: B1003 shell-collapse vergleicht falsch (29.11.): `compare --affected` zeigt unter hoher Last falsche Größen; erst unter ruhiger Last nachstellen.
Geparkt: B907 Chip-Seite unter CI-Last stabil (29.11.): zwei Rote am 27.11. (CI Next 46034625024, 46043288604); wartet auf Wiederauftreten.
Geparkt: B1021 `sketch check` ließ einen Typfehler durch (29.11., bei fa8d772da8): vermutlich veraltete tsbuildinfo, nicht nachstellbar; wartet auf einen echten Fall.

Geparkt: B1017 inventory-page Langsam-Rot unter Last (29.11.): auf rack nicht nachgestellt; wartet auf Wiederauftreten in einem Einzel-Lauf.

Geparkt: B1043 Studio und Timetrack starten klein (30.11.): beide sollen unter niri gleich in ihrer Kachelgröße öffnen, ohne kleines Fenster beim Start.

Geparkt: B1042 rack schläft nach 60 min ohne Job ein (30.11.): wie in `tools/scripts/rack-linux.md` beschrieben (S3).

Geparkt: B1077 `sketch ready` löschte einen Sketch mit neuem Zustand (30.11., 6ac3796992 gebaut): Hold nicht nachgestellt, „nie ungesicherte Dateien löschen“ nicht gebaut; wacht auf, wenn ein Hold wieder einen Sketch mit Änderung schließt.
Geparkt: B1040 CI-Split wirkt auch nach rotem CI (01.12. für B1084): Basis = letzter Lauf mit grüner Gruppe; Biss braucht den ersten CI-Lauf nach dem nächsten Push, wartet auf B1000.
Geparkt: B934 Design-Server blockiert nicht (01.12. für B1086): Probe ef8000fdf1 liegt bereit; wacht beim nächsten Shard-10-Rot auf (Artefakt studio-e2e-server-log-10).
Geparkt: B1083 Tasten im Codex-Pane (01.12. für B1087/B1088): ↑/↓ wählen einen Lauf, Esc schließt; nach B1082.
Geparkt: B1068 Zoom-Fall (01.12.): Tom sah die Varianten beim Zoomen manchmal nebeneinander; nicht nachgestellt (listWidth konstant über 7 Zoom-Stufen und 8 Breiten, Suspect widerlegt). Wacht auf, wenn Tom es wieder sieht. Rest von B1068 fertig (c86510426d).
Geparkt: B1085 Design-Check schließt Auto-Sketch eines verschwundenen Zweigs (01.12. für B1090/B1091): `variant-cell@screen` blieb offen, obwohl `@if (screen())` aus dem Template verschwand.
Geparkt: B1087 Design-Check läuft nur einmal (01.12. für B1090/B1091): fällt der residente Design-Prozess aus, liefen alle 54 tomflix-Parts zweimal (b1064-check-tomflix.log); Cause unbekannt.
Geparkt: B1093 Built-Bild auf lesbarem Grund (01.12. für B1095): erledigter Thread zeichnet blassen Text über das Schachbrett (Shot /tmp/b1064/crop.png).
Geparkt: B931 Spec-Sweep wieder grün (01.12. für B1096): cbea4a36c1 gebaut; wartet auf den nächsten Spec-Sweep-Lauf auf next.
Geparkt: B1070 Kommentar auf den ganzen Sketch (01.12. für B1097): noch nichts gebaut; Tom weiß noch nicht, wie es aussehen soll.

Geparkt: B1092 `design check` öffnet Auto-Sketches wie der Slow-Runner von `design serve` (Fund Builder 01.12. aus B1064): geparkt für B1101; nimmt den nächsten freien Platz.

Geparkt: B814 Tempo-Plan Paket 1: Maschinen (01.12. für B1102): offen `VERDACCIO_NPM_TOKEN` von heavy.mjs weitergeben oder laut scheitern, `--forward 4500..4505` dokumentieren; fifagg-Visual auf rack noch nicht pixelgleich.

Geparkt: B1082 Codex-Zeile nur in der startenden Session (54e1bee397 gebaut, Biss rot/grün): wartet auf den Shot von Doc- und Builder-Pane nach einem Codex-Lauf; 01.12. geparkt für B1103.

Geparkt: B1105 Bewegungs-Tool sieht SMIL-Animationen (Fund Builder 01.12. bei B1078): `motion` meldet für `studio-menu.winter-busy` „runs no animation“, Studio zeigt die Busy-Bewegung der Marke nicht; Suspect: SVG `<animate>` (SMIL) wird nicht erkannt. Geparkt, weil die Queue voll ist; nimmt den nächsten freien Platz.

Geparkt: B1073 Schnellste Design-Schleife ist im Sketch (01.12. für B1022): Runde 2 mit echter Änderung ~13,8 s statt Ziel 10 s; r16-r18 brachten nichts (r18 Bild-Store: Treffer 86/22, aber 9038 vs. 8955 ms); nächster Hebel r19 = die parallele Kette render-check / undeclared / missing-states (je ~6-7 s) kürzen.

Geparkt: B1097 Kommentar-Marke öffnet per Klick (01.12.): r1/r2 nicht nachgestellt; e2e auf zoom-chip öffnet Marken mit und ohne Agenten-Antwort (aria-pressed, Thread-Panel nicht im Shot). Toms Sketch logo@snow-busy ist nach Merge 7b8fd7c36b weg, Thread addc erledigt. e2e-Entwurf uncommittet, Bericht `.claude/handoffs/agent-results/b1097-r2-result.md`. Wacht auf, wenn Tom es wieder sieht (Sketch und Kommentar-ID nennen).

Geparkt: B1116 Overlay-Router nach iOS-Zurück-Wisch (32c12338db gebaut, Biss rot ohne Fix: components 1/3, cdk 3/3): nicht belegt. iOS-Sim kann es nicht zeigen: der idb-Rand-Wisch löst `popstate` aus, aber `hasUAVisualTransition` ist false (keine System-Zurück-Geste; `.claude/handoffs/b1116-sim-shots/`). Beweis: Tom wischt auf dem iPhone auf fifagg-Staging nach dem Hotfix (Filter-Overlay `/fc/competitions`, „Nations“).

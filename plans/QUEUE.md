# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1234 | Kalte Sketch-Liste mit echtem Abstand zum e2e-Limit | Die kalte Canvas-Liste bleibt auf CI Next unter 40 s Max (5 grüne Läufe in Folge, Listing-Zeit aus den Logs); die feste 60-s-Grenze bleibt. | Doc 06.12.: Maßstab ist CI, nicht rack --cpus 2 (rack mit vorgebauten Dists 51,6 s / 2× Timeout, härter als CI). CI baut die Dists vorher, kein buildMissingDist (b1234-r2.md). CI grün 47610160555: 10,0-36,9 s, knapp. Nächster Schritt: nur Diagnose im e2e – bei Timeout Server-Phasenzeiten und offenes Produkt/Job drucken; kein Fortschritts-Warten (die Grenze fing B1226). Readiness-Patch verworfen (agent-results/b1234-codex-e2e.patch). Danach 5 grüne Next-Läufe greppen; sonst weiter über B1177. Diagnose drin (49f1bd704c: bei Timeout druckt der e2e den Server-Trace seit Listenstart). Letzte 5 grüne Next-Läufe (47605950381 … 47620134535), Max der Listenzeit je Lauf: 38,5 / 40,5 / 41,0 / 36,9 / 44,2 s – Ziel noch nicht erreicht. Wartet auf CI Next 47623370116 (7b102f6d9f): erster Lauf mit `[listing-trace]`; daraus B1177-Schritt 15. B1235 (06.12.) Suspect: Trace-Ausgabe im e2e (2× rot mit, 1× grün ohne: 47625878154), nicht bewiesen. Offen danach: lokales 2-CPU-A/B Trace an/aus (Beweis), dann Trace mit gepufferten/async Writes wieder rein. 47625878154 Listen-Max 41,2 s – letzte 5: 40,5 / 41,0 / 36,9 / 44,2 / 41,2 s, Ziel nicht erreicht. Wartet auf B1177-Schritt 16c (Class-Facts-Füllung einmal im Produkt teilen). Nach Schritt 16 (6d1e80be04) CI Next 47634832050 grün: n=24, Listenzeit 14,3-43,0 s; Ziel nicht erreicht, Serie 0. B1235 geschlossen: Suspect nicht bestätigt, kein Slowdown mit Trace auf rack 2 CPU (Studio-Shard 1/15, 2 Worker, 5+5 Läufe, Dists vorher gebaut wie auf CI: grün je 4/5, Suite-Mittel ohne/mit Trace 5m37/5m31, Max /__design/system 1,5-2,3 / 0,9-3,5 s), CI-Rot nicht reproduziert; Trace wieder drin (Revert von 4d520a6e52). Geht CI mit Trace wieder rot, ist das der nächste Datenpunkt. Befund: in beiden Armen traf das 60-s-Timeout der kalten Liste nur den ersten Lauf eines frischen Checkouts (A1, B1), dieselbe Form wie Schritt 11/13; der nächste B1234/B1177-Schritt zielt auf diesen kalten Erstlauf. Gemessen (B1177-Schritt 19, rack 2 CPU): zwei gleichzeitige kalte Listen neben dem Studio-Build laufen immer ins Timeout (K1, K2: 4/4, CPU-Warten: ruleProblemsOf 14,5 s Wand / 2,2 s CPU). B1177 beendet mit Schritt 22 (06.12.): CPU je Compare nur 18-26 % der Wandzeit, der Rest wartet auf Shots (lokale Zeichen-Warteschlange bis 41 s, Shot-Store-Lock des anderen Servers 34,7 s); CPU-Tuning erreicht < 40 s nicht. Nächster Schritt: die Liste wartet nicht mehr auf Compares, liefert states/targets sofort und den Compare-Status nach; zweiter Hebel: ein Server zeichnet, der andere liest das gespeicherte Bild. | Builder |
| B1237 | Client-Lauf: Hover/Aktiv der Titelkarte sichtbar | Ein tomflix-Client-Lauf liefert eine title-card, deren Hover und Aktiv sich klar vom Grundzustand abheben, passend zu einer Karte, die fast nur aus dem Posterbild besteht; der Fix liegt in Studio, Check oder Produkt-Skill, nie in einer tomflix-Zeichnung. | Tom 06.12.: tomflix ist ein Test des Tools (Basis: alter Design-Call, nie tomflix-clean); SDK-Sessions zeichnen dort nichts. Toms Werte (scale 1.01 / 0.99 + brightness 0.8) waren nur Beispiele. Alte Entscheidung 27.10.: Karte ohne Aufhellen bei Hover. Cause: die schwachen Zustände (Hover brightness 1.12, hellt also auf; Aktiv 0.92) kamen aus der SDK-Redraw-Variante d (B1222), `states` ohne Grid-Zeile neben rest, Runde 2 mit `--drops`; WEAK-STATE/REST-LIKE vergleichen nur Zustände neben rest im Grid. Gebaut baa87533a7 (feat): INTERACTION-ROUND verweigert hover/focus-visible/active einer späteren Runde ohne Grid-Zeile neben rest; Produkt-Skill verlangt bei Bild-Parts einen Hinweis, den das Bild nicht verdeckt (Ring, Schatten, Scrim, starkes Abdunkeln). Bite: 2 Specs rot/grün, Scratch-Kopie `sketch ready components/title-card` endet mit 1. Lücken gebaut 4150300aad (feat): ready verweigert Interaktionszustände ohne rest in Edit-Sketches gemergter Parts und ein `--drops` einer Interaktion, die eine Variante noch zeichnet; Bite 2 rot/7 grün, Kopie des Laufs 2026-12-05 endet mit 1; Lücke 1 live nicht verifiziert. Fertig erst mit einem neuen tomflix-Client-Lauf; derselbe Lauf prüft B1238 (Grundfarbe #0b0f16 aus der Vorlage, 9ce0ff7c3f, auf einer Lauf-Sketch noch nicht verifiziert). | Builder |
| B716 | Live-Frame klar zeigen | Das Live-Badge einer Sketch steht im Kopf ihres Frames wie im System-Canvas (242bdd69e0), nicht fest in der Canvas-Ecke. | Toms Meldung 24.11.; HEAD: sketches.component.html:395 `absolute top-space-3 right-space-3`. 06.12. aus B1242 zurück. | Builder |
| B1241 | Server stürzt am eigenen Lock ab | Hält ein Design-Server .ethlete/cache/studio/decisions.lock selbst, verweigert product-lock.acquire ihm den Lock nicht mehr und der Server läuft weiter. | Cause (B1177-Schritt 22, Spur): POST /__design/sketch-decision brach ab (`UND_ERR_SOCKET`), weil Server-PID 1368 endete: acquire verweigerte den Lock, der PID 1368 selbst als Halter nannte, während recoverInterrupted Sketches listete. Logs agent-results/b1241-logs/. Bite: der e2e-Fall „[Merge] a sketch merged while its view is open“ oder eine Spec mit selbst gehaltenem Lock. | Builder |

Geparkt: B1236 e2e „hero phone frames stand under their column heads from a cold load“ flakt (06.12.): Suspect: transposed() set by a late list-width measure under load, not reproduced; condition-wait candidate b1236-logs/new.mjs; wakes at the next red with that case.
Geparkt: B1178 Timetrack-Kleinkram vom 03.12. (03.12.): (1)/(2)/(3)/(5) gebaut (siehe git log); offen (4) Stand-in-Zeile „tracks/20261203_stage-rendering“ bekommt ein neues FIFAGG-Ticket, wacht auf, wenn sein Key da ist.

Geparkt: B676 Frame-Präsentation je Schicht (Spec-Blatt, Zoom-Sprung, Layout): Studio-Teil des Komponenten-Blatts reverted, Patch `.claude/handoffs/b676-sheet/studio-part.patch` plus `untracked/`; wartet auf Tom (Entscheidung Zoom 25.11.: Beschriftungen skalieren mit).

Geparkt: B768 Kalte Sketch-Ansicht, slow-run-Worker-Speicher: Warmer Reload nicht nachgestellt; offen kalter Start (Mac 12,9-24,6 s) und Worker-Wachstum 861 → 1205 MB; wartet auf Mac-Lauf nach B894.

Geparkt: B687 Automatischer Kunden-Vorlauf (26.11.): `yarn client-run --if-due` gebaut (3d3e0fb8c0); wartet auf Toms nächtliche Cron-Zeile und auf den Doc-Aufruf vor Tomflix-Läufen.
Geparkt: B713 Timetrack-Absturz 24.11.: nicht wieder aufgetreten (Fernarbeit 2ae1055b6 gebaut); wartet auf einen neuen Absturz mit Zeitpunkt.

Geparkt: B855/B856 Tools-Specs unter Last (27.11.): nicht nachgestellt; wartet auf das Log eines echten roten Laufs.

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

Geparkt: B1077 `sketch ready` löschte einen Sketch mit neuem Zustand (30.11., 6ac3796992 gebaut): Hold nicht nachgestellt, „nie ungesicherte Dateien löschen“ nicht gebaut; wacht auf, wenn ein Hold wieder einen Sketch mit Änderung schließt.
Geparkt: B934 Design-Server blockiert nicht (01.12. für B1086): Probe ef8000fdf1 liegt bereit; wacht beim nächsten Shard-10-Rot auf (Artefakt studio-e2e-server-log-10).
Geparkt: B1068 Zoom-Fall (01.12.): Tom sah die Varianten beim Zoomen manchmal nebeneinander; nicht nachgestellt (listWidth konstant über 7 Zoom-Stufen und 8 Breiten, Suspect widerlegt). Wacht auf, wenn Tom es wieder sieht. Rest von B1068 fertig (c86510426d).
Geparkt: B1087 Design-Check läuft nur einmal (01.12. für B1090/B1091): fällt der residente Design-Prozess aus, liefen alle 54 tomflix-Parts zweimal (b1064-check-tomflix.log); Cause unbekannt.
Geparkt: B931 Spec-Sweep wieder grün (01.12. für B1096): cbea4a36c1 gebaut; wartet auf den nächsten Spec-Sweep-Lauf auf next.
Geparkt: B1070 Kommentar auf den ganzen Sketch (01.12. für B1097): noch nichts gebaut; Tom weiß noch nicht, wie es aussehen soll.

Geparkt: B814 Tempo-Plan Paket 1: Maschinen (01.12. für B1102): Token-Weitergabe und `--forward` fertig (10a8f6c48b); offen fifagg-Visual auf rack noch nicht pixelgleich.
Geparkt: B1167 rack-Spiegel-Kopie gegen laufenden Fetch (03.12., aus B814): erster rack-Lauf scheiterte mit „cp: cannot stat …/ethlete-mirror.git/objects/pack/tmp_pack_*“, heavy fiel auf tank zurück; Suspect: die Kopie läuft parallel zu einem Fetch in den Spiegel. Wacht beim nächsten Auftreten auf.

Geparkt: B1073 Schnellste Design-Schleife ist im Sketch (01.12. für B1022): Runde 2 mit echter Änderung 18,8 s (studio-menu-Replay, r19 03.12.: Runde 1 25,8 s, Runde 2 ohne Änderung 9,1 s) statt Ziel 10 s; r16-r19 ohne Gewinn. Kritischer Pfad ist der Render-Check: unchangedAffectedOf 4,8 s, 97 SSR-Module seriell 1,5-2,2 s, 18 Seiten-Öffnungen nach der Änderung (b1073-r19-result.md).

Geparkt: B1097 Kommentar-Marke öffnet per Klick (01.12.): r1/r2 nicht nachgestellt; e2e auf zoom-chip öffnet Marken mit und ohne Agenten-Antwort (aria-pressed, Thread-Panel nicht im Shot). Toms Sketch logo@snow-busy ist nach Merge 7b8fd7c36b weg, Thread addc erledigt. e2e-Entwurf uncommittet, Bericht `.claude/handoffs/agent-results/b1097-r2-result.md`. Wacht auf, wenn Tom es wieder sieht (Sketch und Kommentar-ID nennen).

Geparkt: B1147 render-early-base auf rack (aus B1000, 02.12.): Shard 2 zweimal rot, „page-100 did not draw its content within 15000 ms“ (thumb.ts:97); in CI nicht gesehen (46933827602, 46938591520 grün). Wacht beim nächsten Rot auf.
Geparkt: B1160 overlay-drag-to-dismiss.spec.ts wackelt (02.12., aus B1157): auf HEAD 3 von 6 Läufen rot, zeitabhängig; Cause unbekannt; wacht beim nächsten CI-Rot auf.
Geparkt: B1107 Windows- und macOS-Bundle von ethlete-studio ohne Rerun (03.12.): Hash-Fehler beim nsis-Download und vier macOS-arm64-Abbrüche (Runner nicht erhalten); Entwürfe heilen beim nächsten Push (next.47 veröffentlicht). Wacht auf, wenn ein Abbruch wiederkommt; dann NSIS mit Retries vorladen oder macOS-Runner-Fallback (app-releases-Skill zuerst).
Geparkt: B1149 `sketch ready` kalt in 10 s (03.12.): kalt 14-17 s, gebunden an Renderer-CPU beim Zeichnen; s9/s12/s13/s14 ohne Gewinn (b1149-s1x.md); nächster Hebel braucht Umbau von inspect (Lanes vor allen Part-Modulen starten) oder weniger Zustände je Check.

Geparkt: B1131 Discord-Call endet, wenn Tom ihn verlässt (02.12. für B1161): Call-Zeile lief bis Mitternacht; Suspect Vesktops Capture-Stream mit Ersatzquelle; Tom OK für Logger `pw-dump --monitor` beim nächsten Discord-Call (beitreten, verlassen, Headset aus). Tom 03.12.: Di 01.12. zeigt weiter „(39) Discord | Meeting #1“ 10:45-24:00 (13 h 15 m).
Geparkt: B1202 Mac auf 22 % CPU gedrosselt (05.12., aus B1177): 25-74 s je `system --json`, Basisläufe streuen; Suspect Thermik oder Energiesparmodus. Wacht auf, wenn der Mac wieder als Messmaschine gebraucht wird.
Geparkt: B1195 Kommentar-Pin im breiten Sketch (05.12.): grün in 6 Läufen seit 8783940f7f (zuletzt 47536644753), lokal grün; Cause unbekannt, der Fall druckt jetzt die Frame-Oberkante. Wacht beim nächsten Rot auf Shard 10/15 auf.
Geparkt: B715 Lint-Regel gegen festen sichtbaren Text (24.11., beim Umbau verloren, 06.12. zurück): noch nichts gebaut; wartet auf einen freien Slot.
Geparkt: B702 Typo-Durchgang Studio (24.11., beim Umbau verloren, 06.12. zurück): noch nichts gebaut; wartet auf einen freien Slot.

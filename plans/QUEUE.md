# Warteschlange

Alle offenen Zeilen, höchstens 15 ([Prozess](../docs/process.md)). Der Builder nimmt die erste offene Zeile; eine fertige Zeile löscht der Commit, der sie fertig macht.

<!-- prettier-ignore -->
| ID | Zeile | Ziel | Stand | Wer |
| --- | --- | --- | --- | --- |
| B1148 | Rotes CI: Chip-Zeilen ändern sich nach dem Wheel-Zoom | CI Next ist wieder grün, und der Fall „[Chip] no row size change after a wheel zoom settles“ (Studio-e2e 5/15) besteht, weil die Zeilenhöhe nach dem letzten Wheel-Schritt fest bleibt. | 06.12. zweimal rot in Folge (47654330054 Rerun, 47656546221 Versuch 1): Zeilen 198,263 → Vorschau 344,447 → gesetzt 393,493. Rotes CI hält den Push 94c9596171..7710cc14dd (B716, B715, B1241-Changeset, B1243). Kein Commit schuld (zwischen grün b3d98466fc und rot d9c3a3c41f nur 4150300aad, ohne UI; d9c3 Versuch 2 grün); nicht die Ursache von ffb8bd0941. Suspect: auf CI fehlen den Zeilen vor dem Zoom 18 px, nach dem Setzen wachsen sie Zeile für Zeile um 49 px nach (0,9-1,3 s), also eine späte Höhenmeldung je Zeile (Live-Frame oder Font), auf die der Fall nicht wartet. Auf tank 4/4 grün. Probe apps/ethlete-studio/e2e/b1148-probe.e2e.mjs (Höhen der ersten Zeile); nächster Schritt: Probe auf CI oder rack (b1148-red.md). | Builder |
| B1234 | Kalte Sketch-Liste mit echtem Abstand zum e2e-Limit | Die kalte Canvas-Liste bleibt auf CI Next unter 40 s Max (5 grüne Läufe in Folge, Listing-Zeit aus den Logs); die feste 60-s-Grenze bleibt. | d71ce86da9 (06.12., feat): die Liste antwortet vor den visuellen Compares, die laufen danach; Studio fragt die Route nach; ein geöffneter Sketch wartet weiter auf seinen Compare; `comparisons=wait` = altes Verhalten. Bite: Listing-Spec rot/grün; rack kalte Liste 39,7 → 16,8 s. Offen: 5 grüne CI-Next-Läufe < 40 s (Listenzeit aus den Logs) und der Merge-Fall; Push wartet auf CI Next 47660141209 (B1148). | Builder |
| B1237 | Client-Lauf: Hover/Aktiv der Titelkarte sichtbar | Ein tomflix-Client-Lauf liefert eine title-card, deren Hover und Aktiv sich klar vom Grundzustand abheben, passend zu einer Karte, die fast nur aus dem Posterbild besteht; der Fix liegt in Studio, Check oder Produkt-Skill, nie in einer tomflix-Zeichnung. | Tom 06.12.: tomflix ist ein Test des Tools (Basis: alter Design-Call, nie tomflix-clean); SDK-Sessions zeichnen dort nichts. Toms Werte (scale 1.01 / 0.99 + brightness 0.8) waren nur Beispiele. Alte Entscheidung 27.10.: Karte ohne Aufhellen bei Hover. Cause: die schwachen Zustände (Hover brightness 1.12, hellt also auf; Aktiv 0.92) kamen aus der SDK-Redraw-Variante d (B1222), `states` ohne Grid-Zeile neben rest, Runde 2 mit `--drops`; WEAK-STATE/REST-LIKE vergleichen nur Zustände neben rest im Grid. Gebaut baa87533a7 (feat): INTERACTION-ROUND verweigert hover/focus-visible/active einer späteren Runde ohne Grid-Zeile neben rest; Produkt-Skill verlangt bei Bild-Parts einen Hinweis, den das Bild nicht verdeckt (Ring, Schatten, Scrim, starkes Abdunkeln). Bite: 2 Specs rot/grün, Scratch-Kopie `sketch ready components/title-card` endet mit 1. Lücken gebaut 4150300aad (feat): ready verweigert Interaktionszustände ohne rest in Edit-Sketches gemergter Parts und ein `--drops` einer Interaktion, die eine Variante noch zeichnet; Bite 2 rot/7 grün, Kopie des Laufs 2026-12-05 endet mit 1; Lücke 1 live nicht verifiziert. Fertig erst mit einem neuen tomflix-Client-Lauf. Lauf 2026-12-06-1420: B1238 bestätigt (foundations-colors a: ground rgb(11 15 22)); title-card nur Runde 1 im Ruhezustand („hover and focus follow in round 2 after the pick“), Lauf brach 13:37 ab (B1245), also B1237 nicht prüfbar. Wartet auf den nächsten Lauf nach B1245. | Builder |
| B1244 | Motion-Tool wieder mit UI in Studio | Studio zeigt für eine Motion wieder Keyframe-Leiste und Timeline, und die Timeline steuert den Live-Frame, im neuen Studio-Design. | Slice 1 5fe52cd429 (06.12., feat): Keyframe-Leiste und Timeline wieder unter dem Part-Canvas (aus 8cf715654e^); e2e „a motion shows its keyframe strip, and its timeline drives the live frame“ grün; auf tomflix nicht geprüft. Nächster Schritt: Studio-Sketch components/motion-timeline im neuen Look, dann portieren. | Builder |
| B1245 | Client-Lauf verliert die Anmeldung | Ein tomflix-Client-Lauf über mehr als eine Stunde endet nicht mit „OAuth token revoked“, und der Agent im Sandbox erreicht localhost über ::1 ohne Proxy. | Gebaut 78ec077888 (06.12., feat): sandbox.sh erlaubt platform.claude.com (Token-Refresh), NO_PROXY/no_proxy mit ::1,[::1]; Spec 2/2 rot/grün, Wegwerf-Sandbox live ok. Nicht neu bauen. Wartet nur auf den Beweis: tomflix-Client-Lauf über 1 h (läuft seit 06.12. abends, agent-results/client-run-1206b.log). | Builder |
| B1249 | Loop-Motion hat eine Timeline | Eine Motion, die nur loopt (studio comment-draft busy→busy), meldet ihre Dauer, und die Timeline zeigt und steuert sie statt „0 / 0 ms“ mit totem Regler. | Fund aus B1244 Slice 1 (06.12.): die Motion antwortet mit end 0. | Builder |
| B1251 | Motion-Prüfungen: Endbild und Reduced Motion | `design check` meldet eine Motion, deren letzter Frame nicht dem Shot ihres `to`-Zustands gleicht, und eine Motion, die bei reduzierter Bewegung verschwindet oder ohne Grund mehr als Opacity animiert. | Tom 06.12. Q3 ok, aus B1243 (Motion-Plan 1a1e623bbd^); check-rules.ts hat keine solche Regel. Der Motion-Editor (A35) bleibt geparkt. | Builder |
| B1252 | Werkzeug-Reste aus der alten Liste B | Eine Lint-Regel meldet handgebaute Fokusringe und nachgebaute `et-button`-Innereien (B60), `et design new` gibt es nicht mehr (B90, design-command.ts:218), `elements/canvas-frames` hat seinen neuen Namen (E12), und in Studio sind `ethlete/no-native-title` und NATIVE-TITLE (`nativeTitle: 'deny'` in .ethlete/design/config.json) Fehler (B11). | Tom 06.12. Q7 und Q7b ok, aus B1243. Füllarbeit. | Builder |
| B1253 | Timetrack-ADRs auflösen | `libs/timetrack/docs/adr` ist weg: jede noch gültige Entscheidung daraus steht als Test mit einem Satz Kommentar, der Rest ist gelöscht. | Tom 06.12. Q8: keine ADRs mehr, Entscheidungen sind Tests (process.md). B693 (58 Dateien) fiel in fe4416779c aus der Queue. Füllarbeit. | Builder |
| B1254 | studio-menu `open` bewegt sich in der Zeit | Die Motion `open` von studio elements/studio-menu hat eine zeitbasierte Animation, die `motion shots` zeigt, statt nur scroll-/view-getriebener Animationen. | Fund aus B1250 (25c46c14f6, 06.12.): `motion shots elements/studio-menu open` antwortet „runs no animation“; Suspect Zeichenfehler im Sketch. | Builder |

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

Geparkt: B814 Tempo-Plan Paket 1: Maschinen (01.12. für B1102): Token-Weitergabe und `--forward` fertig (10a8f6c48b); offen fifagg-Visual auf rack noch nicht pixelgleich.
Geparkt: B1167 rack-Spiegel-Kopie gegen laufenden Fetch (03.12., aus B814): erster rack-Lauf scheiterte mit „cp: cannot stat …/ethlete-mirror.git/objects/pack/tmp_pack_*“, heavy fiel auf tank zurück; Suspect: die Kopie läuft parallel zu einem Fetch in den Spiegel. Wacht beim nächsten Auftreten auf.

Geparkt: B1073 Schnellste Design-Schleife ist im Sketch (01.12. für B1022): Runde 2 mit echter Änderung 18,8 s (studio-menu-Replay, r19 03.12.: Runde 1 25,8 s, Runde 2 ohne Änderung 9,1 s) statt Ziel 10 s; r16-r19 ohne Gewinn. Kritischer Pfad ist der Render-Check: unchangedAffectedOf 4,8 s, 97 SSR-Module seriell 1,5-2,2 s, 18 Seiten-Öffnungen nach der Änderung (b1073-r19-result.md).

Geparkt: B1097 Kommentar-Marke öffnet per Klick (01.12.): r1/r2 nicht nachgestellt; e2e auf zoom-chip öffnet Marken mit und ohne Agenten-Antwort (aria-pressed, Thread-Panel nicht im Shot). Toms Sketch logo@snow-busy ist nach Merge 7b8fd7c36b weg, Thread addc erledigt. e2e-Entwurf uncommittet, Bericht `.claude/handoffs/agent-results/b1097-r2-result.md`. Wacht auf, wenn Tom es wieder sieht (Sketch und Kommentar-ID nennen).

Geparkt: B1147 render-early-base auf rack (aus B1000, 02.12.): Shard 2 zweimal rot, „page-100 did not draw its content within 15000 ms“ (thumb.ts:97); in CI nicht gesehen (46933827602, 46938591520 grün). Wacht beim nächsten Rot auf.
Geparkt: B1107 Windows- und macOS-Bundle von ethlete-studio ohne Rerun (03.12.): Hash-Fehler beim nsis-Download und vier macOS-arm64-Abbrüche (Runner nicht erhalten); Entwürfe heilen beim nächsten Push (next.47 veröffentlicht). Wacht auf, wenn ein Abbruch wiederkommt; dann NSIS mit Retries vorladen oder macOS-Runner-Fallback (app-releases-Skill zuerst).
Geparkt: B1149 `sketch ready` kalt in 10 s (03.12.): kalt 14-17 s, gebunden an Renderer-CPU beim Zeichnen; s9/s12/s13/s14 ohne Gewinn (b1149-s1x.md); nächster Hebel braucht Umbau von inspect (Lanes vor allen Part-Modulen starten) oder weniger Zustände je Check.

Geparkt: B1131 Discord-Call endet, wenn Tom ihn verlässt (02.12. für B1161): Call-Zeile lief bis Mitternacht; Suspect Vesktops Capture-Stream mit Ersatzquelle; Tom OK für Logger `pw-dump --monitor` beim nächsten Discord-Call (beitreten, verlassen, Headset aus). Tom 03.12.: Di 01.12. zeigt weiter „(39) Discord | Meeting #1“ 10:45-24:00 (13 h 15 m).
Geparkt: B1202 Mac auf 22 % CPU gedrosselt (05.12., aus B1177): 25-74 s je `system --json`, Basisläufe streuen; Suspect Thermik oder Energiesparmodus. Wacht auf, wenn der Mac wieder als Messmaschine gebraucht wird.
Geparkt: B1195 Kommentar-Pin im breiten Sketch (05.12.): grün in 6 Läufen seit 8783940f7f (zuletzt 47536644753), lokal grün; Cause unbekannt, der Fall druckt jetzt die Frame-Oberkante. Wacht beim nächsten Rot auf Shard 10/15 auf.
Geparkt: B702 Typo-Durchgang Studio (24.11., beim Umbau verloren, 06.12. zurück): noch nichts gebaut; wartet auf einen freien Slot.

Geparkt: B1241b Produkt-Lock eines beendeten Workers (06.12., aab379ddde): Spec rot/grün, im laufenden Server nicht beobachtet, also nicht verifiziert (Commit trotzdem `fix`); ein von einem Worker gestarteter Worker bleibt unverfolgt. Wacht auf, wenn ein Server wieder einen Lock verweigert (die Meldung nennt jetzt pid und threadId).

Geparkt: B1248 hero-Reload malt Frames vor ihrer Box (06.12., CI Next 47660141209, Studio-e2e 1/15): erstes Rot seit B1217, auf tank 4/4 grün (Frames @606-772 ms statt 18209 ms); Suspect: Splash fiel durch den 15-s-Stall-Timer, der Client wartete auf Frames. 4f5b39f47f druckt bei Rot die Zeiten von /__design und frame.html; wacht beim nächsten Rot auf.
Geparkt: Studio-Später-Liste aus B1243 (Tom 06.12.): Chat in Studio (A25, kommt wieder, entfernt b9eeff7a2d), Design-Editor im Figma-Stil (A37, Text in plans/studio/designer-workflow.md), Motion-Editor (A35), Git in Studio (A38), Import von Frontend-Code (A39, plans/studio/existing-code-import.md), Neues-Produkt-Formular (A40), i18n (A34). Wacht auf, wenn Tom eins nennt.
Geparkt: B580 Repo privat (ADR 0342-0347): Tom 06.12.: hängt davon ab, ob die ethlete-CI-Runner laufen; Stand 06.12.: `CI_SELF_HOSTED` = false, keine Self-hosted-Runner registriert. Wacht auf, wenn die Runner laufen.
Geparkt: B666 Windows-Authenticode-Signierung (Tom 06.12.): keine Signierung in .github/workflows; wacht auf, wenn ein Zertifikat da ist (app-releases-Skill zuerst).

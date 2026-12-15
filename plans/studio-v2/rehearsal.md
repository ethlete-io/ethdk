# Rehearsal (B1630)

Tom 14.12. (Q1-Q4). Two rehearsals on two small products stand before every test run for Tom.

## Scope gate

Only what this page names: the `yarn test-run:rehearse` command, the two product templates with their
sample data, the six start prompts, the stand-in, the report and its archive. Nothing in Studio itself;
a stall a rehearsal finds is a new row.

## Loop

1. Rehearsal 1 runs on product A. It repeats after each fix until it has no stall.
2. Then rehearsal 2 runs on product B, the same way.
3. If a fix came from rehearsal 2, rehearsal 2 runs again until clean, then rehearsal 1 runs again as the
   regression check. A stall there starts the loop again.
4. Done when both rehearsals ran clean on the same commit. Only then does Tom get a test run.

A rerun after a fix uses the prompt that found the stall; the regression run of the other rehearsal uses
its next prompt. Each run otherwise takes the next prompt of its product in turn.

A rehearsal is through when colours, font, spacing, radius, logo and both pages are merged and no change request is open: the stand-in logs each change it asks with `stand-in.mjs request <layer>/<name> <change>`, and a later merge of that part closes it (Tom 15.12., construction, no model call).

## Products

Each run makes the product fresh from a template in the repo, with its own sample data (covers, episodes,
orders); no client code.

- **A "Hörbar"**: podcast app, dark, image-heavy. Pages: start (hero carousel, cover rows, navigation) and
  episode (player bar, tabs, episode list). Covers carousel, tabs, scrollable, dark surfaces, a wordmark logo.
- **B "Radwerk"**: bicycle workshop, light, form-heavy. Pages: "Termin buchen" (select, date and time,
  radios, checkbox, error messages) and "Aufträge" (table with sort, filter and status, a dialog or action
  sheet). Covers light surfaces, forms, the date sheet, table, overlays.

## Start prompts

Verbatim, German, as Tom types them (Tom 14.12.: "passt").

### A "Hörbar"

1. Short:
   > Bau mir eine Podcast-App, dunkel. Erstmal Startseite und Folgenseite.
2. Detailed:
   > Ich möchte eine Podcast-App namens Hörbar. Zielgruppe sind Leute, die abends Hörspiele und Wissenspodcasts hören, also eher ruhig und gemütlich, nicht grell. Dunkles Design, ein warmer Akzent (eher Bernstein als Neon), eine gut lesbare, leicht runde Schrift. Ich brauche ein Logo mit Schriftzug. Seiten: eine Startseite mit großem Karussell für neue Folgen und Reihen nach Kategorien, und eine Folgenseite mit Cover, Beschreibung, Player-Leiste und der Episodenliste der Reihe.
3. Content only (tests B1631: foundations must come from the first page):
   > Die Startseite von Hörbar: oben die Navigation mit Start, Entdecken, Bibliothek. Darunter ein Karussell mit fünf neuen Folgen, je mit Cover, Titel und Dauer. Dann drei Reihen: „Weiterhören“ mit Fortschritt, „Hörspiele“, „Wissen“, jeweils horizontal scrollbar. Klick auf ein Cover öffnet die Folgenseite: Cover groß, Titel, Reihe, Beschreibung, Tabs „Folgen“ und „Über die Reihe“, unten eine feste Player-Leiste.

### B "Radwerk"

1. Short:
   > Ich brauche eine Web-App für meine Fahrradwerkstatt, hell und klar. Kunden sollen Termine buchen, ich will die Aufträge sehen.
2. Detailed:
   > Radwerk ist eine kleine Fahrradwerkstatt in der Stadt. Die App soll freundlich und handwerklich wirken, hell, mit einem kräftigen Grün als Akzent und einer sachlichen Schrift. Logo: einfaches Zeichen plus Name. Zwei Seiten: „Termin buchen“ für Kunden (Rad-Typ wählen, Leistungen ankreuzen, Wunschtermin mit Datum und Uhrzeit, Kontaktdaten, Pflichtfelder mit klaren Fehlermeldungen) und „Aufträge“ für die Werkstatt (Tabelle mit Kunde, Rad, Leistung, Termin, Status; sortier- und filterbar; Klick öffnet die Details zum Ändern des Status).
3. Content only:
   > Seite „Termin buchen“: Schritt 1 Rad-Typ (Stadtrad, E-Bike, Rennrad, Kinderrad) als Auswahl. Schritt 2 Leistungen zum Ankreuzen: Inspektion, Bremsen, Schaltung, Platten, mit Preis. Schritt 3 Datum und Uhrzeit, nur Werktage 9–18 Uhr. Schritt 4 Name, Telefon, E-Mail, Bemerkung. Unten „Termin anfragen“. Ohne Telefon oder E-Mail kommt eine Fehlermeldung. Die zweite Seite „Aufträge“ zeigt alle Buchungen als Tabelle, filterbar nach Status (offen, in Arbeit, fertig), mit einem Detail-Dialog pro Auftrag.

## Designer and stand-in

- The designer runs as `claude -p`. A question ends its turn; the stand-in answers in Tom's role and
  continues the same session with `claude -p --resume <id> "<answer>"`. tmux only if `--resume` fails.
- Permissions: an allow list in the run folder plus `--permission-mode dontAsk`. No dialog ever waits; a
  refused tool is a stall in the report.
- The stand-in gets a short role brief from Tom's past test runs: how he picks, which notes he writes,
  short German answers. It answers at once (prompt cache stays warm).

## Report and archive

Every run is kept so Tom can read it later: `plans/rehearsals/<date>-<product>-<n>.md`, committed. It holds
the commit, the prompt, every designer question with the stand-in's answer verbatim, every stall with
command, output and time, what got merged, and the tokens of the run. The run folder stays on disk
with the full transcripts; the report names its path.

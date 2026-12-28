# standings

## `et-standings`

A league or group table: positions, the participants, played/won/drawn/lost, the points they rank by, and recent form where the competition reports it.

- `rows`: `readonly NormalizedStandingRow[]`; required. The rows, in the order they should appear - this never re-sorts them.
- `zones`: `readonly StandingsZone[]`; default `[]`. Position bands that mean something (promotion, relegation, advancing).
- `highlightedRowId`: `string`; not set by default. The `id` of the row to single out - "your team" in a table of twenty.
- `showLegend`: `boolean`; default `true`. Draw the legend under the table.
- `labels`: `Partial<StandingsLabels>`; not set by default. Override this instance's strings - see {@link provideStandingsLabels } for the app-wide version.
- `[(expandedRows)]`: `readonly string[]`; default `[]`. The `id`s of the rows whose detail is open.
- `expandMode`: `single`, `multiple`; default `multiple`. `'single'` closes the open row when another one opens; `'multiple'` lets rows open independently.
- `extraColumns`: `readonly StandingsExtraColumn[]`; default `[]`. Stat columns added after the built-in ones, filled from each row's `extraStats`.
- `participantLink`: `(row: NormalizedStandingRow) => StandingsParticipantLink`; not set by default. Makes each participant a link: answer with an `href` string, router commands, or `null` for no link.

## `[etStandings]`

Headless standings: takes rows and zone bands and works out what each row means - which band it sits in, whether it is the one to highlight - plus the strings the table announces.

- `rows`: `readonly NormalizedStandingRow[]`; required. The rows, in the order they should appear - this never re-sorts them.
- `zones`: `readonly StandingsZone[]`; default `[]`. Position bands that mean something (promotion, relegation, advancing).
- `highlightedRowId`: `string`; not set by default. The `id` of the row to single out - "your team" in a table of twenty.
- `showLegend`: `boolean`; default `true`. Draw the legend under the table.
- `labels`: `Partial<StandingsLabels>`; not set by default. Override this instance's strings - see {@link provideStandingsLabels } for the app-wide version.
- `[(expandedRows)]`: `readonly string[]`; default `[]`. The `id`s of the rows whose detail is open.
- `expandMode`: `single`, `multiple`; default `multiple`. `'single'` closes the open row when another one opens; `'multiple'` lets rows open independently.
- `extraColumns`: `readonly StandingsExtraColumn[]`; default `[]`. Stat columns added after the built-in ones, filled from each row's `extraStats`.
- `participantLink`: `(row: NormalizedStandingRow) => StandingsParticipantLink`; not set by default. Makes each participant a link: answer with an `href` string, router commands, or `null` for no link.

## `ng-template[etStandingsFormTooltip]`

Replaces the text tooltip of a labelled form result with your own template, for a card instead of a string.

## `et-standings-pick`

A group table a viewer predicts the order of: the participants as a list of cards, reorderable by drag and by keyboard, with the advancing cut drawn where the qualifying places end.

- `participants`: `readonly NormalizedMatchParticipant[]`; required. The participants of the group, in the order the backend listed them.
- `storedPicks`: `readonly StandingPick[]`; default `[]`. Picks already stored, by position - what the order starts as before anyone moves a row.
- `advancingCount`: `number`; default `0`. How many positions advance.
- `locked`: `boolean`; default `false`. Refuse every move, keeping the order readable.
- `[(order)]`: `readonly string[]`; not set by default. The order on screen, as participant ids.
- `labels`: `Partial<StandingsLabels>`; not set by default. Override this instance's strings - see {@link provideStandingsLabels } for the app-wide version.

## `[etStandingsPick]`

Headless group picks: owns the order a viewer arranges a group table into, where it starts from, and where the advancing cut falls.

- `participants`: `readonly NormalizedMatchParticipant[]`; required. The participants of the group, in the order the backend listed them.
- `storedPicks`: `readonly StandingPick[]`; default `[]`. Picks already stored, by position - what the order starts as before anyone moves a row.
- `advancingCount`: `number`; default `0`. How many positions advance.
- `locked`: `boolean`; default `false`. Refuse every move, keeping the order readable.
- `[(order)]`: `readonly string[]`; not set by default. The order on screen, as participant ids.
- `labels`: `Partial<StandingsLabels>`; not set by default. Override this instance's strings - see {@link provideStandingsLabels } for the app-wide version.

## `ng-template[etStandingsPickMark]`

Fills the slot at the end of every pick row with the app's own mark - what the pick scored, a check, a cross, the position it turned out to be.

## `ng-template[etStandingsRowDetail]`

Makes every standings row expandable.

## Functions

Called in the class, imported from `@ethlete/components`.

- `normalizeEthleteGroupRanking(options: { group: EthleteGroupRankingInput; advancingColor?: RegisteredColorThemeName | ColorTheme; advancingLabel?: string; }): { caption: string; rows: NormalizedStandingRow[]; zones: StandingsZone[]; }` `EthleteGroupRankingInput` → its rows plus the zone its `qualifiedPlayers` implies, which is the one piece of banding the API knows about: the top N advance. The label is yours to pass, since "advance to the playoffs" and "qualify for the finals" are the same field and different words. The example's `'success'` is a theme name its app registered; pass one of yours.
- `normalizeEthletePlacement(placement: EthletePlacementInput): NormalizedStandingRow` `EthletePlacementInput` → `NormalizedStandingRow`. A plain function, like every adapter in this library: call it wherever the data arrives, and another API writes its own `(data) => NormalizedStandingRow`. `score` is what the API ranks by, so it becomes `points`; the difference is derived from the game points either side has taken off the other, which is the only difference a placement can express. The list views carry no form history - fill `form` in afterwards if you have it elsewhere.

## Types

- `ColorTheme`: Made by `injectDefaultColorTheme` (`core/theming`), `injectSemanticColorTheme` (`core/theming`).
  - `name`: `string`.
  - `type?`: `error`, `success`, `warning`.
  - `isDefault?`: `boolean`.
  - `primary`: `ThemeSwatch`.
  - `secondary?`: `ThemeSwatch`.
  - `tertiary?`: `ThemeSwatch`.
- `ColorThemeType`: `error`, `success`, `warning`.
- `EthleteColorThemeNameRegistry`: `object`.
- `EthleteColorThemeNames`: `object`. Augmentable registry for the literal set of color theme names an app defines.
- `EthleteGroupRankingInput`: The group ranking fields `normalizeEthleteGroupRanking` reads.
  - `groupName`: `string`.
  - `qualifiedPlayers`: `number | null`.
  - `placements`: `readonly EthletePlacementInput[]`.
- `EthleteMediaInput`: The media fields `normalizeEthleteMedia` reads.
  - `original?`: `string | null`.
  - `path`: `string | null`.
- `EthleteParticipantInput`: The participant fields `normalizeEthleteParticipant` reads; `gamertag` exists on player participants only.
  - `id`: `string`.
  - `name`: `string | null`.
  - `code`: `string | null`.
  - `emblem`: `EthleteMediaInput | null`.
  - `footballClubEmblem?`: `EthleteMediaInput | null`.
  - `gamertag?`: `string | null`.
- `EthletePlacementInput`: The placement fields `normalizeEthletePlacement` reads.
  - `participant`: `EthleteParticipantInput | null`.
  - `position`: `number`.
  - `score`: `number`.
  - `wins`: `number`.
  - `ties`: `number`.
  - `losses`: `number`.
  - `ownPoints`: `number`.
  - `enemyPoints`: `number`.
  - `gameAmount`: `number`.
- `LegacyColorThemeName`: `EthleteColorThemeNameRegistry extends { name: infer N extends string } ? N : never`.
- `NormalizedMatchCountry`: The country a participant represents, as a national team, a player's nationality, or a club's league.
  - `code`: `string`. An identifier for the country, e.g. an ISO 3166 code (`'DE'`).
  - `name`: `string`. The country's display name, drawn next to its flag.
  - `flag`: `NormalizedMedia | null`. The flag.
- `NormalizedMatchParticipant`: One side of a match: a team, a player, a club. Made by `normalizeEthleteParticipant` (`match`).
  - `id`: `string`.
  - `name`: `string | null`. Display name - team name, gamertag.
  - `code`: `string | null`. Short code for compact rendering (`'FCB'`).
  - `subtitle`: `string | null`. A quieter second line under the name: the org behind an esports roster, the club behind a squad, the region behind a player.
  - `emblem`: `NormalizedMedia | null`. The emblem/avatar.
  - `seed`: `number | null`. Seeding position, when the competition has one.
  - `country?`: `NormalizedMatchCountry | null`. The country this side represents, drawn as a flag and a name under the participant's name.
- `NormalizedMedia`: An image in the form `et-picture` consumes. Made by `normalizeEthleteMedia` (`match`).
  - `sources?`: `(PictureSource | string)[]`. Candidate sources, as `et-picture`'s `sources` takes them.
  - `defaultSrc?`: `PictureSource | string | null`. The fallback the browser uses when no source matches - and the whole image for a plain URL.
- `NormalizedStandingRow`: One row of a table, in the shape `et-standings` draws. Made by `normalizeEthletePlacement`.
  - `id`: `string`. Stable identity, for tracking rows across updates.
  - `position`: `number`. Where the row sits, 1-based.
  - `participant`: `NormalizedMatchParticipant | null`. Who it is.
  - `played`: `number`.
  - `wins`: `number`.
  - `ties`: `number`.
  - `losses`: `number`.
  - `points`: `number`. What the table ranks by - points in most competitions, wins in some.
  - `difference`: `number | null`. Goal or game difference, when the competition tracks one.
  - `form`: `(StandingsFormResult | StandingsFormEntry)[] | null`. Recent results, **oldest first**.
  - `extraStats?`: `Readonly<Record<string, string | number | null>>`. Values for the consumer's `extraColumns`, keyed by each column's `key`.
- `OnThemeColorMap`:
  - `default`: `ThemeColor`.
  - `hover?`: `ThemeColor`.
  - `focus?`: `ThemeColor`.
  - `active?`: `ThemeColor`.
  - `disabled?`: `ThemeColor`.
- `PictureSource`: One candidate set for a `<picture>`, i.e. one `<source>` element. Made by `normalizePictureSource` (`picture`), `withPictureBaseUrl` (`picture`).
  - `type?`: `string | null`. The image's mime type, e.g. `image/webp`.
  - `srcset`: `string`. A single URL, or a comma-separated candidate list with descriptors.
  - `sizes?`: `string | null`. How much space the image will take, so the browser can pick a candidate before it has laid the page out.
  - `media?`: `string | null`. The media query this source applies to - this is what makes art direction possible, as opposed to merely picking a resolution.
- `RegisteredColorThemeName`: `[keyof EthleteColorThemeNames | LegacyColorThemeName] extends [never] ? string : Extract<keyof EthleteColorThemeNames, string> | LegacyColorThemeName`.
- `StandingsFormEntry`: A recent-form result with a label, shown as its tooltip and read as part of its name - the opponent and score, say.
  - `result`: `loss`, `tie`, `win`.
  - `label?`: `string | null`.
- `StandingsFormResult`: `loss`, `tie`, `win`. One result in a participant's recent form.
- `ThemeColor`: `ThemeRGBColor | ThemeHSLColor`.
- `ThemeColorMap`:
  - `default`: `ThemeColor`.
  - `hover`: `ThemeColor`.
  - `focus?`: `ThemeColor`.
  - `active`: `ThemeColor`.
  - `disabled`: `ThemeColor`.
- `ThemeHSLColor`: `` `${number} ${number}% ${number}%` ``.
- `ThemeInkColorMap`:
  - `default`: `ThemeColor`.
  - `hover?`: `ThemeColor`.
  - `focus?`: `ThemeColor`.
  - `active?`: `ThemeColor`.
  - `disabled?`: `ThemeColor`.
- `ThemeRGBColor`: `` `${number} ${number} ${number}` ``.
- `ThemeSwatch`:
  - `color`: `ThemeColorMap`.
  - `onColor`: `OnThemeColorMap`.
  - `inkColor?`: `ThemeInkColorMap`.

## Variables

`--et-match-participant-emblem-size`, `--et-match-participant-font-size`, `--et-match-participant-gap`, `--et-standings-cell-padding-inline`, `--et-standings-expand-chevron-size`, `--et-standings-expand-duration`, `--et-standings-expand-toggle-size`, `--et-standings-font-size`, `--et-standings-pick-drop-duration`, `--et-standings-pick-drop-easing`, `--et-standings-pick-font-size`, `--et-standings-pick-gap`, `--et-standings-pick-preview-duration`, `--et-standings-pick-radius`, `--et-standings-pick-row-height`, `--et-standings-row-height`, `--et-standings-zone-bar-width`, `--et-standings-zone-strength`

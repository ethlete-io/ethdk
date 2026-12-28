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

## Variables

`--et-match-participant-emblem-size`, `--et-match-participant-font-size`, `--et-match-participant-gap`, `--et-standings-cell-padding-inline`, `--et-standings-expand-chevron-size`, `--et-standings-expand-duration`, `--et-standings-expand-toggle-size`, `--et-standings-font-size`, `--et-standings-pick-drop-duration`, `--et-standings-pick-drop-easing`, `--et-standings-pick-font-size`, `--et-standings-pick-gap`, `--et-standings-pick-preview-duration`, `--et-standings-pick-radius`, `--et-standings-pick-row-height`, `--et-standings-row-height`, `--et-standings-zone-bar-width`, `--et-standings-zone-strength`

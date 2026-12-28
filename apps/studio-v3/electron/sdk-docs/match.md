# match

## `[etMatchCardBadge]`

Marks a badge in the card's meta row - a highlight star, a stream or VOD marker.

- `etMatchCardBadge`: `string`; required. What the badge means, spoken as part of the card's accessible name.

## `et-match-card, [et-match-card]`

The default match card: both sides with their emblems, the score or the kick-off, the per-game breakdown of a series, a live badge, and the winner emphasized once there is one.

Takes as content: `[etMatchCardBadge]`.

- `liveColor`: `string | ColorTheme`; not set by default. The color theme the live badge is drawn in.
- `match`: `NormalizedMatch`; not set by default. The match to draw, already normalized - see {@link NormalizedMatch} and the `integrations/` adapters.
- `size`: `auto`, `compact`, `expanded`, `wide`; default `auto`. Which layout to render.
- `showSeeds`: `boolean`; default `false`. Show each participant's seeding position, when they have one.
- `hideNames`: `boolean`; default `false`. Draw emblems only, no names.
- `startTimeFormat`: `string`; not set by default. The date-fns format the kick-off is drawn in.
- `showStartTime`: `boolean`; default `false`. Keep the kick-off visible in the dense `compact` row, which otherwise drops the meta row.
- `interactive`: `boolean`; not set by default. Whether this card is a click target.
- `labels`: `Partial<MatchLabels>`; not set by default. Override this instance's strings - see {@link provideMatchLabels } for the app-wide version.
- `emblemFallback`: `initial`, `shield`; not set by default. What stands in for a missing or failed emblem on both sides - see `MatchParticipantComponent.emblemFallback`.
- `emblemFit`: `contain`, `cover`, `natural`; not set by default. How both sides' emblems fill their frame - see `MatchParticipantComponent.emblemFit`.
- `flagPlacement`: `line`, `emblem`; not set by default. Where both sides' country flags go - see `MatchParticipantComponent.flagPlacement`.
- `animateScoreChanges`: `boolean`; default `true`. Animate the headline values when they change - the score ticker and the accent flash on the side that scored.
- `loading`: `boolean`; default `false`. Draw a placeholder card while the match loads: `aria-busy`, the `loading` label as the accessible name, and no participant, result or kick-off content.

## `[etMatchCard]`

Headless match card: takes a {@link NormalizedMatch} and works out everything a card draws - the score as one string, the kick-off in the active locale, who won, and the single composed name the whole thing announces itself by.

- `match`: `NormalizedMatch`; not set by default. The match to draw, already normalized - see {@link NormalizedMatch} and the `integrations/` adapters.
- `loading`: `boolean`; default `false`. Draw a placeholder card while the match loads: `aria-busy`, the `loading` label as the accessible name, and no participant, result or kick-off content.
- `size`: `auto`, `compact`, `expanded`, `wide`; default `auto`. Which layout to render.
- `showSeeds`: `boolean`; default `false`. Show each participant's seeding position, when they have one.
- `hideNames`: `boolean`; default `false`. Draw emblems only, no names.
- `startTimeFormat`: `string`; not set by default. The date-fns format the kick-off is drawn in.
- `showStartTime`: `boolean`; default `false`. Keep the kick-off visible in the dense `compact` row, which otherwise drops the meta row.
- `interactive`: `boolean`; not set by default. Whether this card is a click target.
- `animateScoreChanges`: `boolean`; default `true`. Animate the headline values when they change - the score ticker and the accent flash on the side that scored.
- `emblemFallback`: `initial`, `shield`; not set by default. What stands in for a missing or failed emblem on both sides - see `MatchParticipantComponent.emblemFallback`.
- `emblemFit`: `contain`, `cover`, `natural`; not set by default. How both sides' emblems fill their frame - see `MatchParticipantComponent.emblemFit`.
- `flagPlacement`: `line`, `emblem`; not set by default. Where both sides' country flags go - see `MatchParticipantComponent.flagPlacement`.
- `labels`: `Partial<MatchLabels>`; not set by default. Override this instance's strings - see {@link provideMatchLabels } for the app-wide version.

## `[etMatchCardGameScores]`

Marks the per-game breakdown of a series (Bo3/Bo5) and names it from the `gameScores` label.

## `[etMatchCardMeta]`

Marks the row that carries the match's label, its live badge and its kick-off.

## `[etMatchCardScore]`

Marks the element that announces the score.

## `et-match-participant, [et-match-participant]`

One side of a match, drawn: emblem, name, and an optional seed.

Takes as content: `[etMatchParticipantEdit]`.

- `participant`: `NormalizedMatchParticipant`; not set by default. The side to draw.
- `compact`: `boolean`; default `false`. Prefer the short `code` over the full name, for a narrow column.
- `hideNames`: `boolean`; default `false`. Draw the emblem without the name, country and subtitle.
- `showSeed`: `boolean`; default `false`. Show the seeding position beside the name, when the participant has one.
- `loading`: `boolean`; default `false`. Draw placeholders instead of an empty slot while the participant is still being fetched.
- `interactive`: `boolean`; not set by default. Whether this is a click target.
- `labels`: `Partial<MatchLabels>`; not set by default. Override this instance's strings - see {@link provideMatchLabels } for the app-wide version.
- `emblemFallback`: `initial`, `shield`; not set by default. What stands in for a missing or failed emblem: the participant's initial in a circle (`'initial'`), or a neutral shield outline with the initial inside it (`'shield'`).
- `emblemFit`: `contain`, `cover`, `natural`; not set by default. How the emblem fills its frame.
- `flagPlacement`: `line`, `emblem`; not set by default. Where the country's flag goes.
- `side`: `home`, `away`; not set by default. Which side of the match this participant is on, for the per-side TBD label.

## `et-match-score`

One drawn value of a match, which rolls when it changes: the old value leaves upward as the new one arrives from below, with a brief accent flash behind them.

- `value`: `string`; required. The value to draw.
- `animate`: `boolean`; default `false`. Roll the value when it changes.
- `subject`: `unknown`; not set by default. What the value belongs to, e.g. a match id.

## `et-match-scoreline`

The centre of a match row: `home : away` with the start time under it.

- `homeScore`: `string | number`; not set by default. The home value.
- `awayScore`: `string | number`; not set by default. The away value.
- `separator`: `string`; default `:`. The text between the two values.
- `time`: `string`; not set by default. The already formatted start time.
- `animate`: `boolean`; default `false`. Roll a value when it changes - see `et-match-score`.
- `subject`: `unknown`; not set by default. What the values belong to, e.g. a match id.

## `et-match-time`

A kick-off or clock time, drawn in tabular figures so a column of them lines up.

Takes as content: anything.

## Functions

Called in the class, imported from `@ethlete/components`.

- `matchParticipantDisplayName(options: MatchParticipantDisplayNameOptions): string` What one side of a match is called, in one string. Extracted so the fallback chain exists once: the participant primitive renders it, and a match card composes its accessible name from it without reaching into the rendered participants. Compact prefers the code and falls back to the name, because a participant with no code still has to be readable in a narrow column. Non-compact does the reverse - a name is what a participant is called, and the code is what's left when the API hasn't sent one.
- `normalizeEthleteMatch(match: EthleteMatchInput): NormalizedMatch` `EthleteMatchInput` (e.g. `MatchListView` / `DetailedMatchListView`) → `NormalizedMatch`, ready for `et-match-card`. A plain function, like the bracket's own integrations: call it wherever the data arrives, or pass it as the bracket's match normalizer. Another API writes its own `(data) => NormalizedMatch` and everything in this domain works the same.
- `normalizeEthleteMatchStatus(status: EthleteMatchStatusInput | null | undefined): NormalizedMatchStatus` `EthleteMatchStatusInput` → the three states presentation turns on. `preparing` is "not started yet"; `started` is the only live one; `finished` and `published` are both over, differing only in whether the result has been released, which is not a thing a card draws differently. `hidden` shouldn't reach a card at all - treated as scheduled rather than throwing, since a hidden match rendering as "not started" is a great deal better than a crash in a list.
- `normalizeEthleteMedia(media: EthleteMediaInput | null | undefined): NormalizedMedia | null` `EthleteMediaInput` → the shape `et-picture` takes. The API hands back one URL, so there is nothing to build a candidate set from - `original` is the full-size asset and `path` the stored one.
- `normalizeEthleteParticipant(participant: EthleteParticipantInput): NormalizedMatchParticipant` or `normalizeEthleteParticipant(participant: EthleteParticipantInput | null | undefined): NormalizedMatchParticipant | null` `EthleteParticipantInput` → `NormalizedMatchParticipant`. A player participant's `gamertag` is the name people actually know them by, so it wins over the account's `name`; a team has no gamertag and falls through to it.
- `resolveNormalizedMatchSideState(match: NormalizedMatch, side: 'home' | 'away'): NormalizedMatchSideState`

## Types

- `EthleteGameInput`: The game fields `normalizeEthleteMatch` reads to build the series breakdown.
  - `homeScore`: `EthleteScoreInput | null`.
  - `awayScore`: `EthleteScoreInput | null`.
  - `matchGameNumber?`: `number | null`.
- `EthleteMatchInput`: The match fields `normalizeEthleteMatch` reads.
  - `id`: `string`.
  - `status`: `finished`, `hidden`, `preparing`, `published`, `started`.
  - `startTime`: `string | null`.
  - `home`: `EthleteParticipantInput | null`.
  - `away`: `EthleteParticipantInput | null`.
  - `homeScore`: `EthleteScoreInput | null`.
  - `awayScore`: `EthleteScoreInput | null`.
  - `games`: `readonly EthleteGameInput[]`.
  - `winningSide`: `away`, `home`.
  - `matchNumber?`: `number | null`.
- `EthleteMatchStatusInput`: `finished`, `hidden`, `preparing`, `published`, `started`. The match lifecycle states of the Ethlete API.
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
- `EthleteScoreInput`: A side's score on a match or a game.
  - `score`: `number | null`.
- `MatchCardNameContext`: What a match card announces about itself, once composed.
  - `home`: `string`. The home side's display name, or the home TBD label (`tbdHome`, else `tbd`) when the slot is empty.
  - `away`: `string`. The away side's display name, or the away TBD label (`tbdAway`, else `tbd`).
  - `result`: `string | null`. How it stands, as the `resultName` label phrased it (`'2 : 1'`, `'FC Berlin won'`), or `null` before there is a result.
  - `resultKind`: `outcome`, `points`, `score`. What the underlying two values are, in case the phrasing should turn on it.
  - `winner`: `string | null`. The winning side's display name, or `null` while undecided or drawn.
  - `startTime`: `string | null`. The kick-off, already formatted for the active locale, or `null` when unscheduled.
  - `status`: `cancelled`, `finished`, `live`, `scheduled`.
  - `label`: `string | null`. The match's `label` (`'Grand Final'`), or its `number` named by `matchNumber`, or `null`.
  - `badges`: `readonly string[]`. The labels of the card's `etMatchCardBadge` badges, in template order.
  - `labels`: `MatchLabels`. Every match label in effect, so this one can reuse the localized `live`, `finished` and `versus`.
- `MatchLabels`: Every string the match components render or announce.
  - `tbd`: `string`. Stands in for a participant that isn't decided yet.
  - `tbdHome?`: `string`. Stands in for an empty home slot, where the side is known.
  - `tbdAway?`: `string`. Stands in for an empty away slot, where the side is known.
  - `live`: `string`. The live badge's text.
  - `finished`: `string`. Announced for a finished match, and shown where a status word is drawn.
  - `scheduled`: `string`. Announced for a match that hasn't started.
  - `cancelled`: `string`. The tag a cancelled match draws, also announced in its accessible name.
  - `loading`: `string`. The card's accessible name while it waits for its match (`loading`).
  - `scoreSeparator`: `string`. Separates the two scores, e.g. `' : '`.
  - `resultName`: `(context: MatchResultNameContext) => string`. How the result is announced - which is not how it is drawn.
  - `versus`: `string`. Sits between the two sides in the wide row, where a match has no result yet.
  - `outcomeWin`: `string`. The winning side's letter, for a match whose `resultKind` is `'outcome'`.
  - `outcomeLoss`: `string`. The losing side's letter.
  - `outcomeDraw`: `string`. Both sides' letter for a drawn match.
  - `emblemAlt`: `(participant: string) => string`. Accessible name for a participant's emblem - the image is decorative beside the name.
  - `seed`: `(seed: number) => string`. A participant's seed, e.g. `'Seed 3'`.
  - `matchNumber`: `(number: number) => string`. Names a match by its `number` when it has no `label`, e.g. `'Match 3'`.
  - `matchName`: `(context: MatchCardNameContext) => string`. The card's whole accessible name.
  - `gameScores`: `string`. Names the per-game breakdown of a series for assistive tech.
  - `gameScore`: `(game: number, score: string) => string`. One game of a series, e.g. `'Game 2: 13 : 11'`.
- `MatchParticipantDisplayNameOptions`:
  - `participant`: `NormalizedMatchParticipant | null`. The side to name.
  - `labels`: `MatchLabels`. The label set in effect - supplies `tbd` when there is nothing else to say.
  - `compact?`: `boolean`; default `false`. Prefer the short `code` over the full name, for a narrow column.
  - `side?`: `away`, `home`. Which side of the match this is, when known.
- `MatchResultNameContext`: The two headline values of a match, for the label that turns them into a phrase.
  - `home`: `string | null`. The home side's value, as drawn (`'2'`, `'3'`), or `null` when the match reports no values.
  - `away`: `string | null`. The away side's value, as drawn, or `null`.
  - `kind`: `outcome`, `points`, `score`. What the two values are - see `NormalizedMatchResultKind`.
  - `winner`: `string | null`. The winning side's display name, or `null` while undecided or drawn.
  - `separator`: `string`. The `scoreSeparator` in effect, passed in so this label honours an override of it.
  - `labels`: `MatchLabels`. Every match label in effect, so this one can reuse the localized strings.
- `NormalizedGameScore`: One game of a series (a map, a leg), as its two scores.
  - `home`: `number`.
  - `away`: `number`.
- `NormalizedMatch`: A match, in the shape this library's match components render. Made by `normalizeEthleteBracketMatch` (`bracket`), `normalizeEthleteMatch`.
  - `id`: `string`.
  - `status`: `cancelled`, `finished`, `live`, `scheduled`.
  - `startTime`: `Date | null`. Kick-off.
  - `home`: `NormalizedMatchParticipant | null`. The two sides.
  - `away`: `NormalizedMatchParticipant | null`.
  - `homeState?`: `occupied`, `predicted`, `unavailable`, `unresolvable`. Defaults to `occupied` when `home` is present and `unavailable` otherwise.
  - `awayState?`: `occupied`, `predicted`, `unavailable`, `unresolvable`. Defaults to `occupied` when `away` is present and `unavailable` otherwise.
  - `homeScore`: `number | string | null`. The headline value each side shows, drawn as-is: goals, rounds, games won in a series, or table points - say which in `resultKind`.
  - `awayScore`: `number | string | null`.
  - `resultKind`: `outcome`, `points`, `score`. Which of the three result forms this match reports - exactly one of them.
  - `gameScores`: `NormalizedGameScore[] | null`. Per-game scores, in order.
  - `winnerSide`: `away`, `home`. Who won, once it is decided.
  - `label`: `string | null`. Free text naming this match - `'Grand Final'`.
  - `number?`: `number | null`. The match's number within its round, drawn through the `matchNumber` label when `label` is `null`.
- `NormalizedMatchCountry`: The country a participant represents, as a national team, a player's nationality, or a club's league.
  - `code`: `string`. An identifier for the country, e.g. an ISO 3166 code (`'DE'`).
  - `name`: `string`. The country's display name, drawn next to its flag.
  - `flag`: `NormalizedMedia | null`. The flag.
- `NormalizedMatchParticipant`: One side of a match: a team, a player, a club. Made by `normalizeEthleteParticipant`.
  - `id`: `string`.
  - `name`: `string | null`. Display name - team name, gamertag.
  - `code`: `string | null`. Short code for compact rendering (`'FCB'`).
  - `subtitle`: `string | null`. A quieter second line under the name: the org behind an esports roster, the club behind a squad, the region behind a player.
  - `emblem`: `NormalizedMedia | null`. The emblem/avatar.
  - `seed`: `number | null`. Seeding position, when the competition has one.
  - `country?`: `NormalizedMatchCountry | null`. The country this side represents, drawn as a flag and a name under the participant's name.
- `NormalizedMatchResultKind`: `outcome`, `points`, `score`. How a competition reports its results - and therefore the **one** thing a card draws for each side.
- `NormalizedMatchSideState`: `occupied`, `predicted`, `unavailable`, `unresolvable`. What a match card knows about how one of its participant slots was filled. Made by `resolveNormalizedMatchSideState`.
- `NormalizedMatchStatus`: `cancelled`, `finished`, `live`, `scheduled`. How far along a match is: the states presentation turns on. Made by `normalizeEthleteMatchStatus`.
- `NormalizedMedia`: An image in the form `et-picture` consumes. Made by `normalizeEthleteMedia`.
  - `sources?`: `(PictureSource | string)[]`. Candidate sources, as `et-picture`'s `sources` takes them.
  - `defaultSrc?`: `PictureSource | string | null`. The fallback the browser uses when no source matches - and the whole image for a plain URL.
- `PictureSource`: One candidate set for a `<picture>`, i.e. one `<source>` element. Made by `normalizePictureSource` (`picture`), `withPictureBaseUrl` (`picture`).
  - `type?`: `string | null`. The image's mime type, e.g. `image/webp`.
  - `srcset`: `string`. A single URL, or a comma-separated candidate list with descriptors.
  - `sizes?`: `string | null`. How much space the image will take, so the browser can pick a candidate before it has laid the page out.
  - `media?`: `string | null`. The media query this source applies to - this is what makes art direction possible, as opposed to merely picking a resolution.

## Variables

`--et-match-card-border-radius`, `--et-match-card-compact-emblem-size`, `--et-match-card-compact-gap`, `--et-match-card-compact-name-font-size`, `--et-match-card-compact-padding`, `--et-match-card-compact-score-font-size`, `--et-match-card-expanded-emblem-size`, `--et-match-card-expanded-gap`, `--et-match-card-expanded-name-font-size`, `--et-match-card-expanded-padding`, `--et-match-card-expanded-score-font-size`, `--et-match-card-font-family`, `--et-match-card-games-font-size`, `--et-match-card-meta-font-size`, `--et-match-card-min-inline-size`, `--et-match-card-minimal-gap`, `--et-match-card-minimal-name-font-size`, `--et-match-card-minimal-padding`, `--et-match-card-minimal-score-font-size`, `--et-match-card-name-font-weight`, `--et-match-card-outcome-font-weight`, `--et-match-card-score-font-family`, `--et-match-card-score-font-weight`, `--et-match-card-status-font-weight`, `--et-match-card-versus-font-size`, `--et-match-card-winner-name-font-weight`, `--et-match-participant-emblem-background`, `--et-match-participant-emblem-border-color`, `--et-match-participant-emblem-border-width`, `--et-match-participant-emblem-natural-radius`, `--et-match-participant-emblem-radius`, `--et-match-participant-emblem-size`, `--et-match-participant-flag-size`, `--et-match-participant-font-size`, `--et-match-participant-gap`, `--et-match-participant-tbd-emblem-border-style`, `--et-match-participant-tbd-emblem-border-width`, `--et-match-scoreline-gap`, `--et-match-scoreline-score-font-size`, `--et-match-scoreline-score-font-weight`, `--et-match-scoreline-time-font-size`

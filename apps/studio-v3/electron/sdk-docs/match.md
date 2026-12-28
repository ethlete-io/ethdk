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

## Variables

`--et-match-card-border-radius`, `--et-match-card-compact-emblem-size`, `--et-match-card-compact-gap`, `--et-match-card-compact-name-font-size`, `--et-match-card-compact-padding`, `--et-match-card-compact-score-font-size`, `--et-match-card-expanded-emblem-size`, `--et-match-card-expanded-gap`, `--et-match-card-expanded-name-font-size`, `--et-match-card-expanded-padding`, `--et-match-card-expanded-score-font-size`, `--et-match-card-font-family`, `--et-match-card-games-font-size`, `--et-match-card-meta-font-size`, `--et-match-card-min-inline-size`, `--et-match-card-minimal-gap`, `--et-match-card-minimal-name-font-size`, `--et-match-card-minimal-padding`, `--et-match-card-minimal-score-font-size`, `--et-match-card-name-font-weight`, `--et-match-card-outcome-font-weight`, `--et-match-card-score-font-family`, `--et-match-card-score-font-weight`, `--et-match-card-status-font-weight`, `--et-match-card-versus-font-size`, `--et-match-card-winner-name-font-weight`, `--et-match-participant-emblem-background`, `--et-match-participant-emblem-border-color`, `--et-match-participant-emblem-border-width`, `--et-match-participant-emblem-natural-radius`, `--et-match-participant-emblem-radius`, `--et-match-participant-emblem-size`, `--et-match-participant-flag-size`, `--et-match-participant-font-size`, `--et-match-participant-gap`, `--et-match-participant-tbd-emblem-border-style`, `--et-match-participant-tbd-emblem-border-width`, `--et-match-scoreline-gap`, `--et-match-scoreline-score-font-size`, `--et-match-scoreline-score-font-weight`, `--et-match-scoreline-time-font-size`

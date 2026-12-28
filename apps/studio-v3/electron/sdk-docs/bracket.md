# bracket

## `et-bracket`

Draws the rounds, matches and connectors for single-elimination, double-elimination or Swiss brackets from `source`.

- `source`: `BracketDataSource<TRoundData, TMatchData>`; required.
- `loading`: `boolean`; default `false`. Marks the bracket as reloading: the drawn bracket stays in place and a busy bar runs along its top, like `et-table`'s `loading`.
- `previousMatchIds`: `(match: BracketMatchSource<TMatchData>) => string[]`; not set by default. The matches feeding each match, upper arm first - the same option `createBracket` takes.
- `columnWidth`: `number`; not set by default.
- `matchHeight`: `number`; not set by default.
- `finalMatchHeight`: `number`; not set by default.
- `finalColumnWidth`: `number`; not set by default.
- `roundHeaderHeight`: `number`; not set by default.
- `roundHeaderGap`: `number`; not set by default.
- `columnGap`: `number`; not set by default.
- `rowGap`: `number`; not set by default.
- `rowRoundGap`: `number`; not set by default.
- `rowSpanRoundId`: `string`; not set by default.
- `thirdPlaceTopOffset`: `number`; not set by default.
- `finalRoundHeaderGap`: `number`; not set by default.
- `alignRoundHeaders`: `start`, `center`; not set by default.
- `focusRoundId`: `string`; not set by default. Move this round to the inline start without changing the bracket's vertical density.
- `focusInset`: `number`; not set by default. Room kept to the inline start of `focusRoundId`, in px - the gutter a one-round panel puts its navigation in, and that a card badge may straddle the card's edge into.
- `lineStartingCurveAmount`: `number`; not set by default.
- `lineEndingCurveAmount`: `number`; not set by default.
- `lineTurnOffset`: `number`; not set by default.
- `lineWidth`: `number`; not set by default.
- `lineDashArray`: `number`; not set by default.
- `lineDashOffset`: `number`; not set by default.
- `disableJourneyHighlight`: `boolean`; not set by default.
- `swissGroupPadding`: `number`; not set by default.
- `swissGroupBorderRadius`: `number`; not set by default.
- `swissGroupBorderWidth`: `number`; not set by default.
- `swissColors`: `Partial<Record<BracketSwissGroupColorType, string>>`; not set by default.
- `layouts`: `readonly BracketLayout<TRoundData, TMatchData>[]`; not set by default. The layouts this instance may draw with, replacing the `provideBracketConfig` list entirely - see {@link BracketLayout}.
- `density`: `default`, `compact`; not set by default. The size everything is drawn at.
- `hideRoundHeaders`: `boolean`; not set by default.
- `showSectionTitles`: `boolean`; not set by default. Titles each part of the bracket - a double elimination's upper bracket, lower bracket and finals - and keeps the title at the inline start of the scroll container while the bracket scrolls sideways.
- `sectionTitleHeight`: `number`; not set by default.
- `sectionTitleGap`: `number`; not set by default. The space between each section title and the first row of its part, in px.
- `finalAlignment`: `center`, `upper`; not set by default. Where a left-to-right double elimination draws its final and bracket reset: `'upper'` (the default) level with the upper bracket final, or `'center'` between the upper and the lower bracket final.
- `showContinueElement`: `boolean`; not set by default.
- `continueColumnWidth`: `number`; not set by default.
- `continueElementHeight`: `number`; not set by default.
- `continueLineDashArray`: `number`; not set by default.
- `roundHeaderComponent`: `BracketRoundHeaderComponent<TRoundData, TMatchData>`; not set by default.
- `matchComponent`: `BracketMatchComponent<TRoundData, TMatchData>`; not set by default.
- `finalMatchComponent`: `BracketMatchComponent<TRoundData, TMatchData>`; not set by default.
- `matchInputs`: `BracketMatchInputs<TRoundData, TMatchData>`; not set by default.
- `continueComponent`: `BracketContinueComponent<TRoundData, TMatchData>`; not set by default.
- `sectionTitleComponent`: `BracketSectionTitleComponent<TRoundData, TMatchData>`; not set by default.
- `matchNormalizer`: `BracketMatchNormalizer<TRoundData, TMatchData>`; not set by default. How to read your match data, for the **default** cards - see {@link BracketMatchNormalizer}.
- `roundHeaderLevel`: `number`. The `aria-level` the default round headers announce themselves at.
- `[(focusedParticipantId)]`: `string`; not set by default. The participant whose journey stays lit, by their id in the source - the pinned counterpart to the hover highlight, and the only one touch and keyboard users get.

## `et-bracket-default-continue`

The bracket's default continue cell: the "and then?" at the end of a stage that feeds a later one rather than crowning a winner.

- `bracketMatches`: `BracketMatch<TRoundData, TMatchData>[]`; required.

## `et-bracket-default-final-match`

The bracket's default **final** cell - deliberately not the same card as every other round.

- `bracketRound`: `BracketRound<TRoundData, TMatchData>`; required.
- `bracketMatch`: `BracketMatch<TRoundData, TMatchData>`; required.
- `bracketRoundSwissGroup`: `BracketRoundSwissGroup<TRoundData, TMatchData>`; required.

## `et-bracket-default-match`

The bracket's default match cell: an [`et-match-card`](/components/match) at `compact`, which is the density a bracket column has room for - two rows, short codes, the winner emphasized.

- `bracketRound`: `BracketRound<TRoundData, TMatchData>`; required.
- `bracketMatch`: `BracketMatch<TRoundData, TMatchData>`; required.
- `bracketRoundSwissGroup`: `BracketRoundSwissGroup<TRoundData, TMatchData>`; required.

## `et-bracket-default-round-header`

The bracket's default column header: the round's name, its swiss group's name where there is one, and how many matches it holds.

- `bracketRound`: `BracketRound<TRoundData, TMatchData>`; required.
- `bracketRoundSwissGroup`: `BracketRoundSwissGroup<TRoundData, TMatchData>`; required.

## `et-bracket-default-section-title`

The bracket's default section title: the localized name of the part of the bracket it heads, one heading level above the round headers.

- `bracketSection`: `BracketGridSection<TRoundData, TMatchData>`; required.

## `et-bracket-participants`

A participants legend with one pin toggle per participant.

- `participants`: `readonly BracketParticipantsEntry[]`; required.
- `[(focusedParticipantId)]`: `string`; not set by default. Two-way.

## `et-bracket-pick-card`

One bracket match as a cell the viewer picks a winner in.

Takes as content: `[etBracketPickCardScore]`.

- `bracketMatch`: `BracketMatch<TRoundData, TMatchData>`; required.
- `normalized`: `NormalizedMatch`; required.
- `pickedSide`: `home`, `away`; not set by default. Which side the viewer picked, or `null` for no pick yet.
- `locked`: `boolean`; default `false`. The deadline for this match has passed: the pick stays visible and stops being changeable.
- `disabled`: `boolean`; default `false`. This viewer may not pick here at all - not signed in, not entered, not their bracket.
- `readonly`: `boolean`; default `false`. A results view rather than a second way to pick: nothing is selectable, no pick marks are drawn, and once the match is decided the side it decided against is dimmed.
- `earlierRoundsClosed`: `boolean`; default `false`. No earlier round is left to predict, so a side no pick of this viewer reaches states that rather than inviting a prediction that can no longer be made.
- `predictedLabel`: `string`; not set by default. Overrides the `pickCardPredicted` label for this card.
- `note`: `string`; not set by default. One line drawn under the card, outside its box, so it never takes height from the card.
- `noteTone`: `muted`, `invalid`; default `muted`. How the `note` reads - see {@link BRACKET_PICK_CARD_NOTE_TONE}.

## `et-bracket-rounds-list`

The same tournament as [`<et-bracket>`](/components/bracket), drawn as a vertical list of rounds instead of a connected grid - the representation that survives a phone, a blog column, or a match-day page.

- `source`: `BracketDataSource<TRoundData, TMatchData>`; required.
- `previousMatchIds`: `(match: BracketMatchSource<TMatchData>) => string[]`; not set by default. The matches feeding each match, upper arm first - the same option `createBracket` takes.
- `selectedRoundId`: `string`; not set by default. Render only this round, by its id in the source.
- `layouts`: `readonly BracketLayout<TRoundData, TMatchData>[]`; not set by default. The layouts this instance may draw with, replacing the `provideBracketConfig` list entirely - see {@link BracketLayout}.
- `hideRoundHeaders`: `boolean`.
- `roundHeaderComponent`: `BracketRoundHeaderComponent<TRoundData, TMatchData>`; not set by default.
- `matchComponent`: `BracketMatchComponent<TRoundData, TMatchData>`; not set by default.
- `finalMatchComponent`: `BracketMatchComponent<TRoundData, TMatchData>`; not set by default.
- `matchInputs`: `BracketMatchInputs<TRoundData, TMatchData>`; not set by default.
- `continueComponent`: `BracketContinueComponent<TRoundData, TMatchData>`; not set by default. Unused here - the list draws no continue element - and accepted so the two hosts take the same bindings.
- `matchNormalizer`: `BracketMatchNormalizer<TRoundData, TMatchData>`; not set by default. How to read your match data, for the **default** cards - see {@link BracketMatchNormalizer}.
- `roundHeaderLevel`: `number`. The `aria-level` the default round headers announce themselves at.

## `et-bracket-skeleton`

A loading placeholder for `et-bracket`: the real bracket layout drawn with an empty source of the given `shape` and skeleton cards, announced once through `et-skeleton`.

- `shape`: `PlaceholderBracketShape`; required. The structure to draw - match it to the bracket that is loading.
- `loadingAllyText`: `string`; not set by default. What a screen reader announces while loading.
- `animated`: `boolean`; default `true`. Run the shimmer.
- `layouts`: `readonly BracketLayout[]`; not set by default.
- `density`: `default`, `compact`; not set by default.
- `columnWidth`: `number`; not set by default.
- `matchHeight`: `number`; not set by default.
- `finalColumnWidth`: `number`; not set by default.
- `finalMatchHeight`: `number`; not set by default.
- `roundHeaderHeight`: `number`; not set by default.
- `roundHeaderGap`: `number`; not set by default.
- `finalRoundHeaderGap`: `number`; not set by default.
- `columnGap`: `number`; not set by default.
- `rowGap`: `number`; not set by default.
- `rowRoundGap`: `number`; not set by default.
- `swissGroupPadding`: `number`; not set by default.
- `swissGroupBorderWidth`: `number`; not set by default.
- `thirdPlaceTopOffset`: `number`; not set by default.
- `hideRoundHeaders`: `boolean`; not set by default.
- `showSectionTitles`: `boolean`; not set by default.
- `sectionTitleHeight`: `number`; not set by default.
- `sectionTitleGap`: `number`; not set by default.
- `showContinueElement`: `boolean`; not set by default.
- `continueColumnWidth`: `number`; not set by default.
- `continueElementHeight`: `number`; not set by default.

## `et-bracket-skeleton-continue`

Reserves space in `et-bracket-skeleton` for the indicator that participants advance to the next stage.

- `bracketMatches`: `BracketMatch<TRoundData, TMatchData>[]`; required.

## `et-bracket-skeleton-final-match`

Renders a title and two participant placeholders for the final match in `et-bracket-skeleton`.

- `bracketRound`: `BracketRound<TRoundData, TMatchData>`; required.
- `bracketMatch`: `BracketMatch<TRoundData, TMatchData>`; required.
- `bracketRoundSwissGroup`: `BracketRoundSwissGroup<TRoundData, TMatchData>`; not set by default.

## `et-bracket-skeleton-match`

Renders the two participant placeholders for a match in `et-bracket-skeleton`.

- `bracketRound`: `BracketRound<TRoundData, TMatchData>`; required.
- `bracketMatch`: `BracketMatch<TRoundData, TMatchData>`; required.
- `bracketRoundSwissGroup`: `BracketRoundSwissGroup<TRoundData, TMatchData>`; not set by default.

## `et-bracket-skeleton-round-header`

Reserves space for a round title in `et-bracket-skeleton`.

- `bracketRound`: `BracketRound<TRoundData, TMatchData>`; required.
- `bracketRoundSwissGroup`: `BracketRoundSwissGroup<TRoundData, TMatchData>`; not set by default.

## Variables

`--et-bracket-journey-endpoint-outline`, `--et-bracket-line-color`, `--et-bracket-move-duration`, `--et-bracket-move-easing`, `--et-bracket-participants-gap`, `--et-bracket-pick-card-border-radius`, `--et-bracket-pick-card-gap`, `--et-bracket-pick-card-mark-size`, `--et-bracket-pick-card-note-font-size`, `--et-bracket-pick-card-note-offset`, `--et-bracket-pick-card-padding`, `--et-bracket-pick-card-slot-font-size`, `--et-bracket-rounds-list-match-gap`, `--et-bracket-rounds-list-round-gap`, `--et-bracket-rounds-list-section-gap`, `--et-bracket-section-title-rule-color`, `--et-bracket-section-title-rule-width`, `--et-match-card-border-radius`, `--et-skeleton-radius`

# Bracket prediction

A [bracket](/components/bracket) the viewer picks the winners in before the matches are played. Two
pieces make one up: `resolveBracketSlot()` reads every slot through the viewer's own picks, and
`<et-bracket-pick-card>` is the cell they pick in. To predict the order of a group table rather than a
knockout pairing, use [standings pick](/components/standings-pick) instead.

Import `BRACKET_IMPORTS` for the bracket and `BRACKET_PICK_CARD_IMPORTS` for the cell, and register a
[layout](/components/bracket#layouts) and a round header card with `provideBracketConfig()`, the same
as for a results bracket - `roundHeaderComponent: BracketDefaultRoundHeaderComponent` when the pick
cell is the only card of your own. `resolveBracketSlot`,
`describeBracketSlot`, `createBracket` and `migrateBracketPicks` are pure functions. All but
`describeBracketSlot` also ship from the framework-free `@ethlete/components/bracket` entry point, which
imports nothing from Angular.

A prediction bracket is a normal `<et-bracket>` with a [card of your
own](/components/bracket#custom-cards) that wraps the pick card. The wrapper resolves the two sides
from the picks your app holds, and writes a new pick back to them:

```ts
import { Component, computed, inject, input } from '@angular/core';
import { BRACKET_PICK_CARD_IMPORTS, BracketMatch, BracketRound, BracketRoundSwissGroup } from '@ethlete/components';

@Component({
  selector: 'app-pick-cell',
  imports: [BRACKET_PICK_CARD_IMPORTS],
  template: `
    <et-bracket-pick-card
      [bracketMatch]="bracketMatch()"
      [normalized]="normalized()"
      [pickedSide]="pickedSide()"
      (pick)="picks.save(bracketMatch().id, $event)"
    />
  `,
})
export class PickCellComponent {
  protected picks = inject(PickStore);

  bracketRound = input.required<BracketRound<RoundData, MatchData>>();
  bracketMatch = input.required<BracketMatch<RoundData, MatchData>>();
  bracketRoundSwissGroup = input.required<BracketRoundSwissGroup<RoundData, MatchData> | null>();

  protected normalized = computed(() => this.picks.normalizedMatch(this.bracketMatch()));
  protected pickedSide = computed(() => this.picks.pickedSide(this.bracketMatch()));
}
```

```html
<et-bracket
  [source]="source"
  [matchComponent]="PICK_CELL"
  [finalMatchComponent]="PICK_CELL"
  [matchHeight]="104"
  disableJourneyHighlight
/>
```

The pick card is two rows tall, so give it more `matchHeight` than a results card needs.
[`disableJourneyHighlight`](/components/bracket#a-prediction-bracket-wants-it-off) belongs here as
well - the highlight reads the real source, and a predicted run is not in it.

## Live demo

@example bracket-prediction/bracket-prediction-interactive 640px

## Your own card in a one-round panel

The pick card is optional. To keep a look of your own, draw the match with your own card and show one
round at a time on a narrow screen. Four pieces make that up:

- **The card** declares the inputs it needs next to the three the bracket sets, and
  [`[matchInputs]`](/components/bracket#passing-your-own-data-to-a-card) fills them from your picks:
  each side resolved with `resolveBracketSlot()`, and the id the viewer picked. It runs in a
  `computed`, so a new pick redraws every card that depends on it.
- **The pick goes back** through a token the host provides. A card's outputs have no binding.
- **`focusRoundId`** moves the round on show to the inline start, and **`rowSpanRoundId`** set to the
  same round packs its matches at the top. Both change as one CSS transition.
- **The panel** is `focusInset + columnWidth + focusInset` wide and clips the rest. Read those values
  with `resolveBracketLayoutSettings()` from the same config you give `provideBracketConfig()`, so the
  chevrons stand in the gutter `focusInset` keeps free.

@example bracket-prediction/bracket-prediction-one-round-panel 640px

## Resolving a slot

`resolveBracketSlot({ bracket, picks, matchId, side })` follows slot provenance through the viewer's
own choices. It resolves winners and losers, table positions, and byes; a malformed cycle or an
incomplete chain returns `null`. It deliberately ignores a later real result when following a
`match-outcome`, so scoring a prediction never rewrites what the viewer chose.

Use `createBracket(source, options)` to link the source first. Slot provenance supplies the feeder
graph by default; for a source whose slots do not carry it, pass `previousMatchIds(match)`
explicitly - and bind the same function to `<et-bracket [previousMatchIds]>`, so the connectors it draws
follow the graph your picks resolve against.

`picks.standingRank({ standingId, rank, match, side })` also names the match and side that ask, so an
app can answer a section with its final table and another with the viewer's own order.

A later stage whose `match-outcome` slots point at matches of an earlier stage resolves across both:
pass the earlier stages as `linkedBrackets`. A feeder is looked up in `bracket` first, then in each
linked bracket in order, so match ids must be unique across all of them.

```ts
resolveBracketSlot({ bracket: knockout, linkedBrackets: [groupStage], picks, matchId, side });
```

### Resolution policies

Three options change how strictly a resolution reads the graph. All default to the behaviour above,
so an existing call is unaffected.

| Option                          | Type                               | Default       |
| ------------------------------- | ---------------------------------- | ------------- |
| `realParticipantOutranksPick`   | `(match: BracketMatch) => boolean` | `() => false` |
| `keepPickWhileFeederSideIsOpen` | `boolean`                          | `false`       |
| `fallBackToRealParticipant`     | `boolean`                          | `false`       |

**`realParticipantOutranksPick`** decides, per match, whether the participant actually standing on a
slot beats what the picks predict for it. It is a predicate rather than a flag because the answer
differs _within_ one bracket:

- **`true` - reality wins.** Wherever a real participant is known, that is the answer. Use it while a
  round is still open: the real pairing is the one the viewer's pick was made against, so the card
  should show it.
- **`false` - the prediction wins** (the default). The picks answer for `match-outcome` and
  `standing-rank` slots even where a result already disagrees. Use it for a locked round, where the
  record of the guess is the point.

It must answer from the match alone and answer the same way for the whole resolution, because the walk
memoizes per slot.

```ts
const lockedRoundIds = new Set(['round-1']);

resolveBracketSlot({
  bracket,
  picks,
  matchId,
  side,
  realParticipantOutranksPick: (match) => !lockedRoundIds.has(match.round.id),
});
```

**`keepPickWhileFeederSideIsOpen`** decides what a predicted winner is worth while its own match is
half-empty. By default a `match-outcome` slot resolves to `null` as soon as either side of the feeder
is unknown. Set it to `true` to keep the pick until both sides are known and it is neither of them -
until then nothing contradicts it. A predicted _loser_ still needs both sides either way, since it is
defined as whoever the viewer did not pick.

**`fallBackToRealParticipant`** decides what a `match-outcome` or `standing-rank` slot answers when
the picks leave it empty. By default it stays empty; set it to `true` to answer with the participant
really standing there instead.

Slots that no prediction can reach (`seed`, `swiss-bucket`, `external`, `unknown`, a slot with no provenance)
still answer with whoever really stands there; a `bye` still advances its occupied side without a pick.

## The pick card

`<et-bracket-pick-card>` is the default operable cell to use from a custom `matchComponent`. Bind its
linked `bracketMatch`, your `normalized` view and `pickedSide`; write `(pick)` back to your prediction
state.

Both sides must be resolved before either becomes a control, so a partial matchup, a bye and a side no
pick reaches are non-focusable text rather than a dead button. The chosen side carries `aria-pressed`
and a filled mark - or, once it is no longer a button (locked, disabled, readonly), a visually hidden
note worded by the `pickCardPicked` label ("Your pick"); a selectable side that is not chosen shows the pick it would make on hover. A
`predicted` side reads in the accent ink colour and carries a visually hidden “Prediction” note,
worded by the `pickCardPredicted` label (or the card's `predictedLabel` input).

The mark is drawn only where a pick is the point - on a selectable side, and on the chosen side even
once it is locked. A slot nobody can ever be picked in gets no mark, so it never reads as a control.

The two sides always split the card's height evenly, whatever each of them holds - a participant row
and a row that only words its slot come out the same height.

How the card draws emblems and country flags is set with
[`provideMatchDefaults`](/components/match#once-for-the-whole-app).

### Three ways a pick stops

| Input      | What it means                                                      | What the card does                                                                               |
| ---------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `locked`   | The deadline for this match passed.                                | Picks stay visible and stop changing; the chosen mark reads settled, not accent.                 |
| `disabled` | This viewer may not pick here at all - not signed in, not entered. | Nothing is a control; only the chosen side keeps its mark.                                       |
| `readonly` | A results view, not a second way to pick.                          | Nothing is a control, no marks; once the match is decided the side it decided against is dimmed. |

They are independent inputs, not one enum: an app can lock a match it also renders read-only.

@example bracket-prediction/bracket-prediction-pick-card-states 360px

### The note line

`note` is one line the card may carry, with `noteTone` of `'muted'` or `'invalid'`; `invalid` also
outlines the card. It is drawn **under the card and outside the card's own box**, in the row gap the
grid keeps free - a line in the flow would take the cell's height from the card and squash its two
rows. It is wired to the sides with `aria-describedby`.

The library does not model _why_ a note exists. A lock, a stale pick, a pick that followed its
participant into this match are all the app's judgement; the card takes the finished sentence.

One line, never a stack: every card in a row is the same height, and a second line would come out of
the card.

```html
<et-bracket-pick-card
  [bracketMatch]="bracketMatch()"
  [normalized]="normalized()"
  [pickedSide]="pickedSide()"
  [locked]="deadlinePassed()"
  [note]="note()"
  (pick)="savePick($event)"
  noteTone="invalid"
>
  <app-points etBracketPickCardScore />
</et-bracket-pick-card>
```

An `invalid` note reads in the app's error color theme (`type: 'error'`). An app that registers none
still works - the note simply stays in the ambient color.

## Wording a slot nobody stands on

`describeBracketSlot(source, labels)` turns a `BracketSlotSource` into one line. `source.label` always
wins: where the competition worded the slot itself, the library repeats that word rather than
inventing one. Only in its absence does the kind decide.

| `kind`          | Reads (default labels)             | Label                               |
| --------------- | ---------------------------------- | ----------------------------------- |
| `match-outcome` | Winner / Loser of an earlier match | `slotMatchWinner`, `slotMatchLoser` |
| `standing-rank` | Group A position 2                 | `slotStandingRank(standing, rank)`  |
| `seed`          | Seed 3                             | `slotSeed(seed)`                    |
| `swiss-bucket`  | Drawn once the round is scheduled  | `slotSwissBucket`                   |
| `bye`           | Bye                                | `slotBye`                           |
| `external`      | Arrives from another competition   | `slotExternal`                      |
| `unknown`       | Not known yet                      | `slotUnknown`                       |
| `source: null`  | Not known yet                      | `slotUnknown`                       |

A slot the data describes without saying where it comes from is `kind: 'unknown'`: it keeps its
`label`. A legacy source without provenance stays `source: null`. **Breaking change:** an exhaustive
switch over `BracketSlotSourceKind` needs a case for `'unknown'`.

@example bracket-prediction/bracket-prediction-slot-sources 360px

A side that a prediction **could** still name is the one case the source does not word. It reads
`slotPredictEarlierRound` ("Predict the earlier round first"), or `slotNotPredicted`
("Not predicted") when the card's `earlierRoundsClosed` input says no earlier round is left to predict
in - the invitation would otherwise ask for something that can no longer be given.

Every string is overridable app-wide through [`provideBracketLabels()`](/components/bracket#localization).

### Fields per kind

`BracketSlotSource` is a union discriminated by `kind`: a `standing-rank` slot requires `standingId`
and `rank`, a `match-outcome` slot requires `matchId` and `role`, and neither accepts the other's
fields. Build slots with the [`bracketSlot` constructors](/components/bracket#data-source).
`standingName` (on a standing rank) and `seed` (on any kind) are optional - the numbers "Group A
position 2" and "Seed 3" are written from them, and `describeBracketSlot` treats a missing field and an
explicit `null` identically. `generateBracketDataForEthlete` sets neither, because the Ethlete match
views carry no seeding position and no source standing.

**Breaking change:** the flat shape with `null` for every field a kind does not use is gone. Replace a
literal such as `{ kind: 'bye', role: null, matchId: null, standingId: null, rank: null, label: null }`
with `bracketSlot.bye()`, and an adapter that maps an API slot by hand with the matching constructor.

**Breaking change:** the pick card's `unresolvableLabel` and `unavailableLabel` inputs are gone. The
first is now `slotPredictEarlierRound` / `slotNotPredicted` plus `earlierRoundsClosed`; the second is
`describeBracketSlot`, which words the slot per kind instead of using one string for all of them.

## Following a pick when the pairing changes

A pick names a **participant**, not a slot. Edit a group's order and a different participant plays
that knockout match - so the pick has to follow its participant, and a pick nothing can honour has to
be reported rather than silently kept.

`migrateBracketPicks()` answers both questions for a whole linked bracket:

```ts
const migration = migrateBracketPicks({
  bracket,
  pickAsMade: (matchId) => draft[matchId] ?? saved[matchId] ?? null,
  lockedMatchIds: new Set(lockedIds),
  standingRank: ({ standingId, rank }) => groupOrder(standingId)[rank - 1] ?? null,
});

// The pick that counts on a match, after every pick has moved.
migration.pickByMatchId[matchId];
// The match a pick was made on, for a match that took one in.
migration.movedFromByMatchId[matchId];
// The pick nothing in the round can honour. Such a match holds no selection.
migration.strandedByMatchId[matchId];
```

| Option           | Type                                                  | Notes                                          |
| ---------------- | ----------------------------------------------------- | ---------------------------------------------- |
| `bracket`        | `Bracket`                                             | Linked, from `createBracket()`                 |
| `pickAsMade`     | `(matchId: string) => string \| null`                 | The pick exactly as the viewer made it         |
| `lockedMatchIds` | `ReadonlySet<string>`                                 | Optional. Picks here neither leave nor arrive  |
| `standingRank`   | `(o: BracketStandingRankPickQuery) => string \| null` | Optional. For `standing-rank` slots            |
| `linkedBrackets` | `readonly Bracket[]`                                  | Optional. Earlier stages a slot may point into |

It also takes the three [resolution policies](#resolution-policies) and forwards them to every
resolution it performs. A pick on a match of a linked stage is read from `pickAsMade` as given, so
migrate an earlier stage first and answer with its result.

**The rules, in order:**

1. Rounds are settled earliest first, in topological order over the declared provenance - a round is
   resolved against the rounds already settled, so those must have moved first.
2. A pick that still names one of the two resolved sides of its own match stays there.
3. A **locked** pick never travels, in or out. It stays where it was made _and_ comes back in
   `strandedByMatchId`: the backend keeps it whatever a later payload leaves out, so moving it would
   misreport it.
4. A pick that names neither side travels to the one match of the **same round** whose sides it does
   name - provided that match holds no valid pick of its own, is not locked, and has not itself
   stranded a pick.
5. A pick nothing in the round can honour is stranded, and its match then holds no selection at all.
6. Stranding is applied after all travelling in the round, so a match carrying the stranded note
   holds no selection even where another pick reached it in the meantime.

"Same round" means the round as it is _played_, not as it is drawn: a mirrored layout splits one round
into two halves to draw either side of the fold, and a pick travels across that fold freely.

Feed the result back through the resolver so the rest of the bracket resolves against the migrated
picks, not the raw ones:

```ts
const picks: BracketPickSet = {
  matchWinner: (matchId) => migration.pickByMatchId[matchId] ?? null,
  standingRank: ({ standingId, rank }) => groupOrder(standingId)[rank - 1] ?? null,
};
```

Use `strandedByMatchId` to drive the "this prediction can no longer be honoured" note and a reset
action, and `movedFromByMatchId` to tell the viewer where a pick came from.

## Changing who fills a standing-rank side

A knockout side fed by a table position ("group A, 2nd") is changed by reordering that table.
`standingRankSides()` lists the sides of a match whose source is a `standing-rank` slot, and
`swapStandingRank()` returns the table order with a chosen participant moved onto that rank:

```ts
const sides = standingRankSides({ bracket, matchId });
// [{ side: 'home', standingId: 'group-a', rank: 2, standingName: 'Group A', participantId: null }]

for (const { standingId, rank } of sides) {
  const order = groupOrder(standingId); // participant ids, rank 1 first
  const next = swapStandingRank({ order, rank, participantId: chosenId });
}
```

`participantId` is who really stands on the side, so a side that is already decided can be left out
of a swap UI. `swapStandingRank` swaps the chosen participant with the one on the rank and always
returns a new array, unchanged when the participant is not in the order or the rank is outside it.
Apply several choices one after the other, each against the order the previous one returned, so two
sides fed by the same table do not undo each other. The candidates (usually the participants who
advance from the table) and the swap UI stay in the application.

Only a **selectable** side is a `<button>`; every other side is a `<div>`. A partial matchup, a bye, a
locked card and a read-only card therefore have no tab stop and no dead control, and a viewer tabbing
through the bracket reaches exactly the picks they can still make.

- **The chosen side carries `aria-pressed`**, and the filled mark next to it is `aria-hidden` - so the
  selection is announced from the control itself, not from a drawn dot.
- **A `predicted` side says so in text.** It reads in the accent ink colour, and the
  `pickCardPredicted` label (default `'Prediction'`, or the card's `predictedLabel` input) is in the accessibility tree but clipped out of
  sight, so a predicted participant is never told apart by colour alone.
- **A side nobody stands on reads its slot** rather than being blank: `describeBracketSlot` words it,
  or `slotPredictEarlierRound` / `slotNotPredicted` does - see
  [Wording a slot nobody stands on](#wording-a-slot-nobody-stands-on).
- **The note is linked with `aria-describedby`** from each side that is a control. A card where
  nothing is a control has no side to link it from, and the note is then read in document order after
  the card.
- Focus is drawn by `etFocusRing`, so a pick keeps the same focus ring as the rest of the library -
  except that it is inset rather than offset outwards, because the card clips anything outside a
  row's own box.

The card is one cell of a [bracket](/components/bracket#accessibility), whose round headings and
scaffolding are described there.

## Theming

Every colour resolves from the app-registered [surface and colour theme](/core/theming) systems: the
card fill and border from `--et-surface-background` and `--et-surface-border`, a hover
from `--et-surface-tint`, the chosen side with its bar and mark from
`--et-tone-fill`, and a locked chosen bar and mark from
`--et-surface-text-muted`. A
`predicted` side's text and an `invalid` note read `--et-tone-text` of the colour theme in
scope - which, for an `invalid` note, is the app's `type: 'error'` theme. No theme name is baked in.

| Token                                   | Default    | What it sizes                                  |
| --------------------------------------- | ---------- | ---------------------------------------------- |
| `--et-bracket-pick-card-border-radius`  | `10px`     | Card corner radius, and the `invalid` outline. |
| `--et-bracket-pick-card-padding`        | `8px 10px` | Padding inside one side.                       |
| `--et-bracket-pick-card-gap`            | `8px`      | Gap between a side's participant and its mark. |
| `--et-bracket-pick-card-mark-size`      | `14px`     | The pick mark's diameter.                      |
| `--et-bracket-pick-card-note-offset`    | `4px`      | Distance from the card's edge to the note.     |
| `--et-bracket-pick-card-note-font-size` | `10px`     | Note text size.                                |
| `--et-bracket-pick-card-slot-font-size` | `13px`     | The text that words a slot nobody stands on.   |

The mark fades in over `120ms` when its match becomes operable, and fills over `120ms` when it is
chosen; the side's tint and the bar fade over the same `120ms`. Under
`prefers-reduced-motion: reduce` every one of them changes at once.

## Error codes

The prediction helpers throw nothing of their own - an unresolvable slot answers `null`. The bracket
they draw into throws `ET34xx`, see
[/components/error-codes#bracket-et34xx](/components/error-codes#bracket-et34xx).

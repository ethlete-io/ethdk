# Bracket compute core

`@ethlete/components/bracket` is the framework-free compute layer behind the
[`@ethlete/components` bracket UI](/components/bracket). It links a `BracketDataSource`, preserves
slot provenance, resolves the participants produced by a viewer's predictions, builds grids and
connector paths, selects registered layouts, and exposes the grid's natural width. The entry point
imports nothing from Angular or `@ethlete/core`, so it also runs in a worker or on a server.

```bash
yarn add @ethlete/components
```

## Link a source

```ts
import { createBracket } from '@ethlete/components/bracket';

const bracket = createBracket(source, { layout: 'left-to-right' });
```

Build slots with the `bracketSlot` constructors (`bracketSlot.matchOutcome('sf-1', 'winner')`,
`bracketSlot.standingRank('group-a', 2)`, ...); `BracketSlotSource` is a union discriminated by `kind`.
When slots carry `homeSource` / `awaySource`, `createBracket` uses their `match-outcome` references
as the relation graph. A `role: 'loser'` slot is left out of it, so no connector is drawn along a loser's
drop into the losers bracket. For a source that keeps graph metadata elsewhere, supply it directly:

```ts
const bracket = createBracket(source, {
  layout: 'left-to-right',
  previousMatchIds: (match) => graph[match.id] ?? [],
});
```

Sources without either form keep the legacy positional relation behavior. The choice is made for the
whole bracket: once any match carries a `match-outcome` slot, every match is linked from the declared
graph, and a match without provenance gets no relation. Pass `onWarning` to hear about it: it is called
with a `BracketWarning` for every match left unlinked that way and every feeder id that names no match.

Every error the engine throws is a `BracketRuntimeError` with a numeric `code` from
`BRACKET_ERROR_CODES` (`ET34xx`), so `error instanceof BracketRuntimeError` tells malformed data apart
from a bug of your own. `validateBracketSource(source, options)` returns that error, or `null`, instead
of throwing it.

A round whose matches are not drawn yet is linked over: its neighbours relate to each other, and the
round still renders as an empty column. A `'mirrored'` layout folds up to the first round it cannot
halve and draws every round after that one whole, so a field that is not a power of two (a bye, an
odd round) converges early instead of splitting past its own middle. A swiss round past the last one
a 3-3 table can hold - an elimination round appended to a swiss stage - collects its undrawn matches
in one group whose `name` is empty, so a round header draws no group label for it.

Grid builders return a `ComputedBracketGrid`; use `bracketGridNaturalWidth(grid)` before rendering to
size or scroll a framework-specific host. `resolveBracketLayout(layouts, mode)` provides the same
first-match registry behavior without depending on Angular layout types.

## Resolve predictions

```ts
import { resolveBracketSlot } from '@ethlete/components/bracket';

const participantId = resolveBracketSlot({
  bracket,
  matchId: 'final',
  side: 'home',
  picks: {
    matchWinner: (matchId) => winnerPicks[matchId] ?? null,
    standingRank: ({ standingId, rank }) => standingPicks[standingId]?.[rank] ?? null,
  },
});
```

The resolver follows winner and loser paths recursively. A bye advances the other side without a
pick. Missing picks, invalid references, and cycles return `null`. By default real match outcomes do not replace
the viewer's chain; `realParticipantOutranksPick` and `keepPickWhileFeederSideIsOpen` change that - see
[resolution policies](/components/bracket-prediction#resolution-policies). Deciding whether a prediction scored
correctly remains application logic.

`isBracketSlotPredictable(source)` is true for `match-outcome`, `standing-rank` and `seed` slots, and false
for `bye`, `external` and undrawn `swiss-bucket` ones.

## Angular rendering

The main `@ethlete/components` entry point re-exports the public
model and adds `<et-bracket>`, `<et-bracket-pick-card>`, Angular layout factories, theming, and
responsive round focus. See the [complete bracket guide](/components/bracket).

## Coming from `@ethlete/bracket`

The `@ethlete/bracket` package is no longer published; its exports moved unchanged to
`@ethlete/components/bracket`. `et update` runs the `bracket-entry-point` migration, which rewrites the
imports and removes `@ethlete/bracket` from `package.json`.

# Match

A match card and the participant primitive it is built from - the two pieces every sport and esport UI repeats:
a fixture list, a results table, a [bracket](/components/bracket) cell, a
["today's matches" rail](/components/sport-recipes#today-s-matches-rail). The card draws
both sides with their emblems, the score or the kick-off, a live badge, the per-game breakdown of a series, and
the winner emphasized once there is one.

Import `MATCH_CARD_IMPORTS` (or `MATCH_PARTICIPANT_IMPORTS` for the primitive alone). No provider is required;
`provideMatchLabels()` localizes the strings and `provideDateLocale()` the kick-off.

```html
<a [match]="match()" [routerLink]="['/matches', match().id]" et-match-card></a>
```

```ts
import { MATCH_CARD_IMPORTS, normalizeEthleteMatch } from '@ethlete/components';

@Component({ imports: [MATCH_CARD_IMPORTS, RouterLink] })
export class MatchListComponent {
  private query = matchListQuery.prepare(); // your own query
  protected matches = computed(() => this.query.response()?.items.map(normalizeEthleteMatch) ?? []);
}
```

## Live demo

@example match/match-default 420px

## Any backend: the normalized match

The card never learns one API's field names. It takes a `NormalizedMatch` - a small, presentation-oriented
view-model owned by this library - and an **adapter** maps whatever your backend returns into it:

```ts
type NormalizedMatch = {
  id: string;
  status: 'scheduled' | 'live' | 'finished' | 'cancelled';
  startTime: Date | null; // null = unscheduled; an invalid Date draws no kick-off
  home: NormalizedMatchParticipant | null; // null = a TBD slot
  away: NormalizedMatchParticipant | null;
  homeState?: 'occupied' | 'predicted' | 'unresolvable' | 'unavailable';
  awayState?: 'occupied' | 'predicted' | 'unresolvable' | 'unavailable';
  homeScore: number | string | null; // the headline value; null = none yet
  awayScore: number | string | null;
  resultKind: 'score' | 'points' | 'outcome'; // what those two values are, or ignored for 'outcome'
  gameScores: { home: number; away: number }[] | null; // Bo3/Bo5/Bo7 games; null = single game
  winnerSide: 'home' | 'away' | null;
  label: string | null; // "Grand Final" - wins over number
  number?: number | null; // named through the matchNumber label while label is null
};

type NormalizedMatchParticipant = {
  id: string;
  name: string | null; // team name, gamertag
  code: string | null; // short code for compact rendering ("FCB")
  subtitle: string | null; // the org behind the roster, the club behind the squad
  emblem: { sources?: (PictureSource | string)[]; defaultSrc?: PictureSource | string | null } | null;
  seed: number | null;
  country?: { code: string; name: string; flag: NormalizedMedia | null } | null; // flag + name under the name
};
```

`homeState` and `awayState` let prediction controls distinguish a real participant, one propagated
from the viewer's earlier pick, a pick that has not resolved yet, and a slot no pick can affect. They
are optional for compatibility: `resolveNormalizedMatchSideState()` defaults a present participant to
`occupied` and an empty one to `unavailable`.

`NormalizedMedia` is deliberately exactly [`et-picture`](/components/picture)'s two inputs, so an emblem is
passed straight through - including a full `srcset` candidate set if your API has one.

### Adapters are plain functions

For an Ethlete API backend, the adapter ships with the library:

| Export                                | Maps                                                     |
| ------------------------------------- | -------------------------------------------------------- |
| `normalizeEthleteMatch(match)`        | `EthleteMatchInput` → `NormalizedMatch`                  |
| `normalizeEthleteParticipant(p)`      | `EthleteParticipantInput` → `NormalizedMatchParticipant` |
| `normalizeEthleteMedia(media)`        | `EthleteMediaInput` → `NormalizedMedia`                  |
| `normalizeEthleteMatchStatus(status)` | `EthleteMatchStatusInput` → the three states             |

The `Ethlete*Input` types list only the fields the adapter reads, so the generated `@ethlete/types` models
(`MatchListView`, `DetailedMatchListView`, `ParticipantViewUnion`, `MediaView`) fit them, and so does a customer
API variant's own extended or reduced model - no cast needed.

The smaller mappers are exported too, so a partial shape can reuse one without the whole match adapter. Any
other backend writes its own `(data) => NormalizedMatch` - no DI, no registration.

Two mapping decisions worth knowing about: a player's non-blank `gamertag` beats the account `name` (it is what people
know them by), and the five API statuses collapse to three - `started` is live, `finished`/`published` are both
over, everything else (including `hidden`) reads as scheduled rather than throwing inside a list. `seed` and
`subtitle` come out `null`: neither is in the list views, and both are easy to fill in after normalizing.

### What goes in the result slot

Not always a score, and this is the part most likely to bite. A competition reports its results in exactly
**one** of three forms, and `resultKind` says which - never two of them at once, because a cell showing `2`
next to `W` says the same thing twice:

| `resultKind` | Draws           | From                          | Announced as      |
| ------------ | --------------- | ----------------------------- | ----------------- |
| `'score'`    | `2` / `1`       | `homeScore` / `awayScore`     | `"2 : 1"`         |
| `'points'`   | `3` / `0`       | the same two fields           | `"3 : 0 points"`  |
| `'outcome'`  | `W` / `L` / `D` | **derived from `winnerSide`** | `"FC Berlin won"` |

```ts
// a knockout that only reports who advanced
{ ...match, resultKind: 'outcome', homeScore: null, awayScore: null, winnerSide: 'home' }
```

@example match/match-outcome 360px

`'outcome'` deriving its letters is what keeps the model honest: `winnerSide` already says who won, so nothing
has to denormalize that into two strings - and a screen reader hears "FC Berlin won" rather than the letter
"W". The letters only appear once the match is finished; before that the kick-off carries the card.

For `'score'`, a single-game match's headline value _is_ that game's score, which is why `gameScores` stays
`null` there rather than listing one game. A best-of-N puts its games in `gameScores` - up to seven for a Bo7 -
and the headline values are then the games each side won.

## Four layouts, one component

The card measures **itself** with a container query, and the same DOM lands on one of four layouts:

| Width     | Layout                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------- |
| < 150px   | **Minimal** - below the dense row: emblems drop entirely, leaving a code and a score                    |
| 150–319px | **Dense row** - a bracket column or a results list: small emblems, no subtitles, no game breakdown      |
| 320–559px | **Featured card** - bigger emblems and score, participant subtitles, the per-game breakdown of a series |
| ≥ 560px   | **Wide row** - the two sides stop stacking and face each other, results meeting in the middle           |

There is nothing to configure and no breakpoint to keep in sync with a layout.

The card never gets narrower than `--et-match-card-min-inline-size` (180px), so the minimal layout only appears where that floor is lowered - the bracket's own cells set it to `0`.

The dense row is deliberately stripped: a bracket cell's round is named by the column it sits in, and its
kick-off by the list around it, so repeating either inside every cell is noise. A **live badge is the one
exception** - it is the reason someone is looking at the card. For the densest cell there is, `hideNames`
drops the names too, leaving emblems and results.

@example match/match-states 640px

`size` pins one when you want the same card everywhere regardless of width:

| `size`       | Renders                                                                                 |
| ------------ | --------------------------------------------------------------------------------------- |
| `'auto'`     | Container query decides (the default)                                                   |
| `'compact'`  | The dense row (minimal below 150px), **and** participant names become their short codes |
| `'expanded'` | Always the featured card                                                                |
| `'wide'`     | Always the wide row                                                                     |

::: tip A phone editor pins `size="compact"`
The `auto` thresholds (150px, 320px, 560px) are constants, not tokens: a container query condition cannot read
`var()`. A card of about 330px on a 390px phone therefore lands on the featured card under `auto`. A layout that
has to stay the dense row at that width pins `size="compact"`, and adds `showStartTime` to keep the kick-off.
:::

::: tip Only an explicit `compact` swaps names for codes
Swapping "Neon Esports" for "NEO" is a text change, and a container query can only change styles. So `auto`
keeps full names and lets them ellipsize; a bracket cell that wants codes sets `size="compact"`.
:::

The wide row is pure CSS over the same markup - the away side is mirrored with `row-reverse`, which is also why
it keeps working in RTL - so nothing re-renders when the card crosses a threshold.

The thresholds are constants rather than tokens, because a `@container` condition may not contain
`var()` - there is nothing a custom property could point at. Tune the layouts through their tokens
instead (see [Theming](#theming)), or pin one with `size`.

Because the card is a container, its own width can never come from its contents. In a block or grid parent that
is exactly right; in a flex row with no width it would collapse, which is what
`--et-match-card-min-inline-size` (180px) guards against.

## Live scores

A live match's values roll when they change: the old value leaves upward as the new one arrives from
below, with a brief flash behind the side that scored. Both values are **real elements** for the length of
the roll - this library never clones a node to animate it - and the outgoing one is dropped on its own
`animationend`, so nothing is left running.

@example match/match-live 420px

The card is **dumb about transport**: it compares the values it is given against the ones it had. Point
[`@ethlete/query`](/query/) polling or a socket at the `match` input and the rest follows.

| Behaviour                     | Rule                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------ |
| First render                  | Never animates - a list arriving with scores on it hasn't seen anything happen |
| A different `match.id`        | Treated as a first render: no roll, no `scoreChange`                           |
| `status` other than `'live'`  | Never animates; a finished result arriving with the page is not a moment       |
| `animateScoreChanges` `false` | No movement, everything else unchanged                                         |
| `prefers-reduced-motion`      | Instant swap, no flash                                                         |

`scoreChange` fires with the side, both values and the numeric `delta` - the hook for the effects the card
deliberately doesn't ship:

```html
<et-match-card [match]="match()" (scoreChange)="onGoal($event)" />
```

```ts
protected onGoal(change: MatchScoreChange) {
  if (change.side === 'home') this.crowdNoise.play();
}
```

It fires on **any** change after the first render, live or not, while `match.id` stays the same - a
corrected result is still a change your app may want to know about. Only the animation is gated to live.

## Badges

Mark any element inside the card with `etMatchCardBadge` and the default card draws it in the meta row, next
to the live badge or the kick-off - a highlight star, a stream or VOD marker. The directive's value is what the
badge means: the meta row is hidden from assistive tech, so each badge label joins the card's composed name
(`matchName` gets them as `badges`, in document order).

```html
<et-match-card [match]="match()">
  <et-badge etMatchCardBadge="Video on demand" size="sm">VOD</et-badge>
</et-match-card>
```

@example match/match-badges 360px

The dense row has no meta row, so it draws no badges; their labels stay in the composed name.

## Loading

While the match is still on its way, set `loading`. The card draws skeleton bones in place of both sides,
sets `aria-busy`, and names itself with the `loading` label (`"Loading match"`) - no participant, result or
kick-off is drawn, even when `match` already holds a stale one. `match` may be `null` until it arrives.

```html
<et-match-card [match]="match()" [loading]="query.loading()" />
```

@example match/match-loading-cancelled 360px

## Cancelled matches

`status: 'cancelled'` draws a `cancelled` tag (`"Cancelled"`) in the meta row, next to the kick-off, and no
result, even when the match carries scores. Both sides step back to the muted color with dimmed emblems, and no
winner is emphasized. The composed name ends in the `cancelled` label, so a screen reader hears it too. The
dense row keeps its meta row for the tag, as it does for the live badge.

## The card is the link

In a real app a match card is almost always a click target. Rather than owning that, the card puts its whole
accessible name on its **host element** - so making the host the link is all it takes:

```html
<!-- router navigation -->
<a [match]="match()" [routerLink]="['/matches', match().id]" et-match-card></a>

<!-- a shareable detail overlay, via a query-param overlay -->
<a
  [match]="match()"
  [etQueryParamOverlayLink]="matchOverlay"
  [etQueryParamOverlayLinkValue]="match().id"
  et-match-card
></a>

<!-- non-interactive, e.g. a results table -->
<et-match-card [match]="match()" />
```

See [overlay openers](/components/overlay-openers) for the overlay half of that.

::: warning One interactive element, no exceptions
Nothing inside the default card is a click target - scores, emblems and participants are display only. A card
that contains a second link or button is a card whose hit areas fight each other, and whose accessible name is
no longer the match. An affordance that needs its own interactivity (a pin, a follow button) goes **next to**
the card, not inside it.
:::

A card on an `<a>` or `<button>` detects that itself. For a host that is interactive some other way - a `<div>`
wired to an [overlay opener](/components/overlay-openers) with its own `role` and `tabindex` - set
`interactive` explicitly so the hover and focus treatment applies.

## Options

`et-match-card` (element or attribute, `[et-match-card]`), plus the `(scoreChange)` output:

| Input                 | Type                                             | Default  | What it does                                                                                                         |
| --------------------- | ------------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------- |
| `match`               | `NormalizedMatch \| null`                        | `null`   | The match to draw. `null` while it has not arrived (pair it with `loading`).                                         |
| `loading`             | `boolean`                                        | `false`  | Draw the skeleton card; see [Loading](#loading).                                                                     |
| `size`                | `'auto' \| 'compact' \| 'expanded' \| 'wide'`    | `'auto'` | Layout; see above.                                                                                                   |
| `showSeeds`           | `boolean`                                        | `false`  | Draw each participant's seeding position when they have one.                                                         |
| `hideNames`           | `boolean`                                        | `false`  | Emblems and results only, no names. The names stay in the accessible name.                                           |
| `startTimeFormat`     | `string \| null`                                 | `null`   | date-fns format for the kick-off. `null` uses `'P p'` - a rail of today's matches usually wants `'p'`.               |
| `showStartTime`       | `boolean`                                        | `false`  | Keep the kick-off in the dense `compact` row (and the minimal one) - only the time, never label or badges.           |
| `interactive`         | `boolean \| null`                                | `null`   | `null` infers it from the host tag (`<a>` / `<button>`).                                                             |
| `labels`              | `Partial<MatchLabels> \| null`                   | `null`   | Per-instance string overrides.                                                                                       |
| `emblemFallback`      | `'initial' \| 'shield' \| null`                  | `null`   | What stands in for a missing emblem; see [below](#the-shield-fallback). `null` takes the app-wide default.           |
| `emblemFit`           | `'contain' \| 'cover' \| 'natural' \| null`      | `null`   | How both emblems fill their frame; see [below](#photos-flags-and-national-teams). `null` takes the app-wide default. |
| `flagPlacement`       | `'line' \| 'emblem' \| null`                     | `null`   | Each side's country as a line under the name, or its flag alone on the emblem. `null` takes the app-wide default.    |
| `liveColor`           | `RegisteredColorThemeName \| ColorTheme \| null` | `null`   | The live badge's color theme. `null` uses the app's `type: 'error'` theme.                                           |
| `animateScoreChanges` | `boolean`                                        | `true`   | Roll a live match's values when they change. Never animates while the match is not live.                             |

The kick-off is formatted with [date-fns](https://date-fns.org/docs/format) in the app's `DATE_LOCALE` - an app
that calls `provideLocale('de')` should call `provideDateLocale(de)` next to it, or dates stay en-US.

## Participants on their own

`<et-match-participant>` is the same primitive the card draws with - emblem, name and optional seed - and is
worth reaching for in a roster, a standings cell or a filter chip's content:

```html
<et-match-participant [participant]="player()" showSeed />
```

**It takes an attribute form too**, so the whole thing can be one click target - a player card that opens a
profile, a team row that filters a list:

```html
<a [participant]="player()" [routerLink]="['/players', player().id]" et-match-participant showSeed></a>
```

It detects an `<a>` or `<button>` host itself: the host is then named after the participant (without that, the
link reads "FC Berlin emblem FC Berlin"), takes the shared [focus ring](/components/focus-ring), underlines
its name on hover, and loses the button chrome. `interactive` forces it for a host that is a click target some
other way.

| Input            | Type                                        | Default | What it does                                                                                                      |
| ---------------- | ------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `participant`    | `NormalizedMatchParticipant \| null`        | `null`  | `null` renders the `tbd` label against an empty emblem frame.                                                     |
| `side`           | `'home' \| 'away' \| null`                  | `null`  | Which side this is; an empty slot then uses `tbdHome` / `tbdAway`.                                                |
| `compact`        | `boolean`                                   | `false` | Prefer the short `code` over the full name, and drop the subtitle.                                                |
| `hideNames`      | `boolean`                                   | `false` | Draw the emblem without the name, country and subtitle; see [below](#the-emblem-alone).                           |
| `showSeed`       | `boolean`                                   | `false` | Show the seeding position beside the name.                                                                        |
| `loading`        | `boolean`                                   | `false` | Draw [skeleton](/components/skeleton) bones instead of an empty slot.                                             |
| `interactive`    | `boolean \| null`                           | `null`  | `null` infers it from the host tag (`<a>` / `<button>`).                                                          |
| `labels`         | `Partial<MatchLabels> \| null`              | `null`  | Per-instance string overrides.                                                                                    |
| `emblemFit`      | `'contain' \| 'cover' \| 'natural' \| null` | `null`  | How the emblem fills its frame; see [below](#photos-flags-and-national-teams). `null` takes the app-wide default. |
| `flagPlacement`  | `'line' \| 'emblem' \| null`                | `null`  | The country as a line under the name, or its flag alone on the emblem. `null` takes the app-wide default.         |
| `emblemFallback` | `'initial' \| 'shield' \| null`             | `null`  | `'initial'` or `'shield'`; see [below](#the-shield-fallback). `null` takes the app-wide default.                  |

### The emblem alone

`hideNames` draws the emblem without the name block, for a place that shows the name elsewhere or has no space
for it. The name stays in the DOM as visually hidden text, so a screen reader reads it with or without an
image. If the name also stands next to the emblem as text, put `aria-hidden="true"` on the participant so it is
read once.

```html
<et-match-participant [participant]="team()" class="team-emblem" aria-hidden="true" hideNames />
<h4>{{ team().name }}</h4>
```

```css
.team-emblem {
  --et-match-participant-emblem-size: 64px;
  --et-match-participant-emblem-background: transparent;
}
```

`--et-match-participant-emblem-background` takes any `background` value and works with the name drawn, too. The
[shield fallback](#the-shield-fallback) draws its own shape and does not read it.

### Photos, flags and national teams

`emblemFit` sets how the emblem fills its frame:

| Value       | Use it for      | What it does                                                                                            |
| ----------- | --------------- | ------------------------------------------------------------------------------------------------------- |
| `'contain'` | a club crest    | The whole image, letterboxed inside the round frame.                                                    |
| `'cover'`   | a player photo  | The image fills the frame and is cropped by it.                                                         |
| `'natural'` | a national flag | The image keeps its own ratio and is rounded itself, by `--et-match-participant-emblem-natural-radius`. |

With `'natural'` the emblem still takes a square slot, so the rows of a list line up. The frame has no tint
unless `--et-match-participant-emblem-background` is set, and a missing or failed image draws the normal frame
with its fallback.

`flagPlacement="emblem"` draws the `country` as its flag alone, centred on the bottom edge of the emblem. The
flag's `alt` is then the country name. Unlike the country line it stays with `compact` and `hideNames`. Its width
is `--et-match-participant-flag-size`, at most 70 % of the emblem. Half of the flag hangs below the emblem, so
leave space for it.

```html
<et-match-participant [participant]="player()" emblemFit="cover" flagPlacement="emblem" />
<et-match-participant [participant]="nation()" emblemFit="natural" />
```

`et-match-card` takes both inputs and passes them to its two sides:

```html
<et-match-card [match]="match()" emblemFit="natural" />
```

In the dense row a flag on the emblem touches the emblem below it. Set `--et-match-participant-flag-size: 10px`
there to keep them apart; `--et-match-card-compact-gap` does not change the space between the two sides.

#### Once for the whole app

`provideMatchDefaults` sets both values for every component that draws a participant: the match card, the
[bracket](/components/bracket) cards, the [pick card](/components/bracket-prediction), the
[standings](/components/standings) and the [standings pick](/components/standings-pick).

```ts
provideMatchDefaults({ emblemFit: 'natural', flagPlacement: 'emblem' });
```

An input set on a match card or a participant wins over the provider. Without it, `emblemFit` is `'contain'` and
`flagPlacement` is `'line'`. A match card narrower than 150px, such as a bracket cell with `density="compact"`,
hides its emblems, so neither value shows there.

### An edit slot

Mark a control `etMatchParticipantEdit` to project it into the participant - an editor's select or button.
By default it **replaces the name block** (the emblem stays, so a TBD slot keeps its frame);
`etMatchParticipantEdit="beside"` keeps the name and puts the control after it. It works for a `null`
participant, which is how an editor picks one:

```html
<et-match-participant [participant]="match.home">
  <button etMatchParticipantEdit et-button type="button">Select home team</button>
</et-match-participant>
```

@example match/match-edit-slot 420px

### Scoreline and time

`<et-match-scoreline>` is the centre of a match row - `home : away` with the start time under it - for a row
the card's own layout does not fit, such as the editor above. `<et-match-time>` is the tabular time text it
shares with the card.

```html
<et-match-scoreline [homeScore]="match.homeScore" [awayScore]="match.awayScore" time="18:30" />
```

| Input                     | Type                       | Default | What it does                                    |
| ------------------------- | -------------------------- | ------- | ----------------------------------------------- |
| `homeScore` / `awayScore` | `string \| number \| null` | `null`  | The values; `null` draws `-`.                   |
| `separator`               | `string`                   | `':'`   | Text between the values.                        |
| `time`                    | `string \| null`           | `null`  | An already formatted start time, drawn below.   |
| `animate`, `subject`      | `boolean`, `unknown`       | -       | Roll a changed value, as `et-match-score` does. |

Tokens: `--et-match-scoreline-score-font-size` (`16px`), `--et-match-scoreline-score-font-weight` (`700`),
`--et-match-scoreline-time-font-size` (`10px`), `--et-match-scoreline-gap` (`2px`).

`loading` and a `null` participant are different states on purpose: a `null` participant is a decided
**absence** - a bracket match whose feeder hasn't finished - and renders "TBD" at full row height, so nothing
jumps when the name arrives. `loading` is a pending one.

### An emblem that is missing or fails to load

The emblem frame is never empty for a participant that exists. With no emblem at all, or after the file fails
to load, the frame draws the participant's first letter in the muted surface color. A TBD slot gets neither -
it is nobody yet, so the frame stays blank and keeps the row's height.

Nothing is needed on the consumer's side: `<et-picture>` already reports the failure (`data-state`,
`imageError`, the `etPictureError` slot), and the participant supplies the fallback for it - so an `(error)`
handler and a remembered broken `src` in application code can go.

### The shield fallback

`emblemFallback="shield"` swaps the circle for a neutral crest outline - no team art, just a shield stroked in
the surface border color over a faint surface tint - with the participant's initial kept inside it. It is
sized off the emblem size, so the dense row and the featured card scale it, and it follows the surface (light or
dark) like the circle does. It applies to a missing emblem and to a failed one alike, and never to a real
image. The minimal layout hides emblems, shield included. `et-match-card` takes the same input and passes it to
both sides.

Set it once for the app instead of on every card:

```ts
provideMatchDefaults({ emblemFallback: 'shield' });
```

An `emblemFallback` input on a component wins over the provider; the default is `'initial'`.

By default the emblem is drawn with `emblemFit="contain"`, so a logo that is not square is letterboxed inside the round frame
rather than cropped by it.

By default a participant's `country` renders as a line under the name: its flag (decorative, `alt=""`) and the country
name, or the name alone when `flag` is `null`. Like the subtitle, it is dropped by `compact` and in a dense row,
and it is drawn only - never part of the card's composed name. The Ethlete adapter maps no country; set it after
normalizing.

A participant's `subtitle` renders as a quieter second line under the name - the org behind an esports roster,
the club behind a squad. It is dropped in a dense row (and by `compact`), where a second line would double
every row's height.

`matchParticipantDisplayName({ participant, labels, compact, side })` is exported as well: it is the fallback chain
(name → code → `tbd`, reversed for compact, skipping a blank string) that both the primitive and the card's accessible name use, and it
is the right thing to call when you compose a name of your own.

## Localization

Every string comes from one label set, app-wide via `provideMatchLabels()` or per instance via `labels`.
Partial - whatever you leave out keeps its English default.

```ts
provideMatchLabels({
  tbd: 'Offen',
  live: 'Live',
  matchName: ({ home, away, result }) => `${home} gegen ${away}${result ? `, ${result}` : ''}`,
});
```

| Label            | Default                     | Where it shows                                             |
| ---------------- | --------------------------- | ---------------------------------------------------------- |
| `tbd`            | `'TBD'`                     | An undecided participant slot                              |
| `tbdHome`        | `tbd`                       | An empty home slot (optional; falls back to `tbd`)         |
| `tbdAway`        | `tbd`                       | An empty away slot (optional; falls back to `tbd`)         |
| `live`           | `'Live'`                    | The live badge                                             |
| `finished`       | `'Finished'`                | The finished state, where a status word is drawn           |
| `scheduled`      | `'Scheduled'`               | The not-started state                                      |
| `cancelled`      | `'Cancelled'`               | The cancelled tag, and the end of a cancelled card's name  |
| `loading`        | `'Loading match'`           | The card's accessible name while `loading`                 |
| `scoreSeparator` | `' : '`                     | Between the two scores, in the card name and the breakdown |
| `versus`         | `'vs'`                      | Between the two sides in the wide row, before a result     |
| `outcomeWin`     | `'W'`                       | The winning side's letter, for `resultKind: 'outcome'`     |
| `outcomeLoss`    | `'L'`                       | The losing side's letter                                   |
| `outcomeDraw`    | `'D'`                       | Both sides' letter for a draw                              |
| `emblemAlt`      | `(p) => '<p> emblem'`       | The emblem image's alt text                                |
| `seed`           | `(n) => 'Seed <n>'`         | The seed badge's accessible label                          |
| `matchNumber`    | `(n) => 'Match <n>'`        | Names a match by its `number` when it has no `label`       |
| `gameScores`     | `'Games'`                   | Names the per-game breakdown                               |
| `gameScore`      | `(n, s) => 'Game <n>: <s>'` | One game of a series                                       |
| `resultName`     | see below                   | How the result is announced                                |
| `matchName`      | see below                   | The card's whole accessible name                           |

Two of them do the composing, and they are where you change phrasing rather than words:

- **`resultName({ home, away, kind, winner, separator, labels })`** turns the result into the phrase the card
  announces - which is not what it draws. With values it reads `"2 : 1"` (or `"3 : 0 points"`); with none it
  names the winner, `"FC Berlin won"`, or says `"Draw"`. Those words are English in the default, so **a
  localized app overrides `resultName` too**.
- **`matchName({ home, away, result, resultKind, winner, startTime, status, label, badges, labels })`** composes the
  card's whole accessible name, taking `resultName`'s output as `result`. The default reads
  `"Grand Final: FC Berlin vs Neon Esports, 2 : 1, 05/02/2026 8:30 PM, Finished"` - which match, who is
  playing, how it stands, when it kicks off, whether it is still going. The kick-off is in the name wherever
  the card draws it, which is every status but `live`, where the badge takes its place. A cancelled match ends
  in `cancelled` instead of a state word. The labels of the card's `etMatchCardBadge` badges follow at the end.

Both get `labels`, the whole set in effect, and the default `matchName` speaks its `versus`, `live`,
`finished` and `cancelled` - so localizing those localizes the name without rewriting `matchName`.

## Build your own card

The headless tier is `[etMatchCard]`: all the derived state, none of the layout. Put it on the element that is
the card and read the state off it.

```html
<a #card="etMatchCard" [match]="match()" [routerLink]="['/matches', match().id]" etMatchCard>
  <span etMatchCardMeta>{{ card.formattedStartTime() }}</span>
  <span>{{ card.homeName() }}</span>
  <span>{{ card.awayName() }}</span>
  <span etMatchCardScore>{{ card.result() }}</span>
</a>
```

| Member                                        | Type                            | What it is                                                |
| --------------------------------------------- | ------------------------------- | --------------------------------------------------------- |
| `resolvedLabels()`                            | `MatchLabels`                   | Injected labels with this instance's `labels` applied     |
| `homeName()` / `awayName()`                   | `string`                        | Display names, full even where the card draws codes       |
| `result()`                                    | `string \| null`                | The announced phrase: `'2 : 1'`, `'FC Berlin won'`        |
| `drawsScore()` / `drawsOutcome()`             | `boolean`                       | Which result form this card is drawing (never both)       |
| `homeOutcome()` / `awayOutcome()`             | `string \| null`                | The W/L/D letters, for `resultKind: 'outcome'`            |
| `winnerName()`                                | `string \| null`                | The winning side's display name                           |
| `separatorText()`                             | `string`                        | What goes between the sides in the wide row               |
| `gameScores()`                                | `NormalizedGameScore[] \| null` | The series breakdown                                      |
| `gameScoreText(gameScore)`                    | `string`                        | One game in the same `'13 : 11'` shape                    |
| `formattedStartTime()`                        | `string \| null`                | Kick-off in the active locale, `null` for an invalid date |
| `accessibleName()`                            | `string`                        | The composed name (also bound to the host's `aria-label`) |
| `badgeLabels()`                               | `string[]`                      | The labels of the `etMatchCardBadge` badges, in DOM order |
| `isLive()` / `isFinished()` / `isScheduled()` | `boolean`                       | The status, as predicates                                 |
| `isCancelled()`                               | `boolean`                       | Whether the match is cancelled (draws no result)          |
| `loading()`                                   | `boolean`                       | Whether the card waits for its match                      |
| `showsShortNames()`                           | `boolean`                       | Whether participants render as codes                      |
| `isInteractive()`                             | `boolean`                       | Whether the card is a click target                        |

The host also carries `data-status`, `data-size`, `data-result-kind`, `data-winner`, `data-interactive`,
`data-hide-names` and `data-loading` (with `aria-busy`) - the layout rules are written against those, so your own can be too.

Four optional parts wire the accessibility that is easy to get wrong:

| Part                    | What it does                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `etMatchCardScore`      | Makes the element a polite, atomic live region, so a score arriving over a poll or socket is announced once as `"2 : 1"` |
| `etMatchCardMeta`       | Hides the label/badge/kick-off row from assistive tech - all three are already in the composed name                      |
| `etMatchCardBadge`      | Adds the badge's label (its value) to the composed name; the default card projects it into the meta row                  |
| `etMatchCardGameScores` | Names the breakdown from the `gameScores` label and gives it an explicit `role="list"`                                   |

Each throws [`ET4300`](/components/error-codes#match-et43xx) in dev mode when used outside an `[etMatchCard]`.

## Accessibility

- **One name per card.** The composed `matchName` lands on the host as `aria-label`, so a screen reader reads
  the match rather than walking six unrelated fragments. A card that is not a link becomes `role="group"` (an
  unlabelled `div` cannot carry a name); a card on an `<a>` or `<button>` keeps its native role.
- **Score changes are announced once.** The result sits in a visually hidden, polite, atomic live region that is
  in the DOM from the start - a region added at the same moment as its value announces nothing. The drawn
  digits and outcome letters are `aria-hidden`, so a goal is read as `"3 : 1"` and not three times over.
- **Outcomes are phrased, not spelled.** `resultKind: 'outcome'` draws `W` / `L`; what gets announced is
  `"FC Berlin won"`, because the letters carry no meaning read aloud.
- **Nothing a layout hides is lost.** The dense row drops the label and kick-off from the _drawing_ only; both
  are still in the card's composed name, which is what a screen reader reads. Same for `hideNames`. The
  subtitle is the exception: it is drawn only, and never part of the composed name.
- **The meta row is hidden** (`aria-hidden`) because the label, live badge, kick-off and every
  `etMatchCardBadge` label are all in the card's name already.
- **The series breakdown stays exposed**, as a real list, with each game numbered (`"Game 2: 8 : 13"`) - a bare
  `"8 : 13"` says nothing on its own.
- **Emblems** are named from `emblemAlt`, and a seed badge from `seed`, since the digit alone is meaningless.
- **Keyboard**: a card on an `<a>`/`<button>` is focusable and activatable natively, and shows the shared
  [focus ring](/components/focus-ring). The card adds no key handling of its own - there is nothing inside it
  to move focus between.
- **Reduced motion**: the live badge's pulse stops under `prefers-reduced-motion: reduce`, and a score
  change swaps instantly instead of rolling.

## Theming

Colors come entirely from the app-registered [surface and color theme](/core/theming) systems: surface tokens
for the card's background, border and text, and the **color theme in scope** for the live badge - which the
component points at the app's `type: 'error'` theme by default, so it is red without this library naming a
theme. Override it per card with `liveColor`, or leave it unset in an app that registers no error theme and the
badge follows the ambient color scope.

The winning side's accent bar uses `--et-tone-fill` from the color scope the card sits in, so a
bracket in a branded scope marks its winners in that brand's accent.

Sizing is one token per layout, so a value you set survives the container query switching modes. The wide row
reuses the featured card's tokens and changes only the arrangement:

| Token                                      | Default | What it sets                                              |
| ------------------------------------------ | ------- | --------------------------------------------------------- |
| `--et-match-card-border-radius`            | `10px`  | The card's corner radius                                  |
| `--et-match-card-min-inline-size`          | `180px` | The floor that keeps a card in a flex row from collapsing |
| `--et-match-card-compact-padding`          | `10px`  | Padding, dense row; `block inline` sets two               |
| `--et-match-card-expanded-padding`         | `16px`  | Padding, featured card; `block inline` sets two           |
| `--et-match-card-compact-gap`              | `6px`   | Row gap, dense row                                        |
| `--et-match-card-expanded-gap`             | `12px`  | Row gap, featured card                                    |
| `--et-match-card-compact-emblem-size`      | `20px`  | Emblem size, dense row                                    |
| `--et-match-card-expanded-emblem-size`     | `36px`  | Emblem size, featured card                                |
| `--et-match-card-compact-name-font-size`   | `13px`  | Participant name size, dense row                          |
| `--et-match-card-expanded-name-font-size`  | `15px`  | Participant name size, featured card                      |
| `--et-match-card-compact-score-font-size`  | `14px`  | Score size, dense row                                     |
| `--et-match-card-expanded-score-font-size` | `20px`  | Score size, featured card and wide row                    |
| `--et-match-card-minimal-padding`          | `6px`   | Padding, minimal layout; `block inline` sets two          |
| `--et-match-card-minimal-gap`              | `3px`   | Row gap, minimal layout                                   |
| `--et-match-card-minimal-name-font-size`   | `11px`  | Participant name size, minimal layout                     |
| `--et-match-card-minimal-score-font-size`  | `12px`  | Score size, minimal layout                                |

Typography has its own tokens, so an app can restyle the card's type without overriding a selector. Families
are unregistered and fall back to `inherit`; weights take a number:

| Token                                     | Default   | What it sets                                    |
| ----------------------------------------- | --------- | ----------------------------------------------- |
| `--et-match-card-font-family`             | `inherit` | The whole card's font                           |
| `--et-match-card-score-font-family`       | `inherit` | The scores and W/L/D letters                    |
| `--et-match-card-meta-font-size`          | `11px`    | The meta row: label, badges, live tag, kick-off |
| `--et-match-card-versus-font-size`        | `11px`    | The separator between the sides in the wide row |
| `--et-match-card-games-font-size`         | `11px`    | The per-game breakdown                          |
| `--et-match-card-name-font-weight`        | `400`     | Participant names                               |
| `--et-match-card-winner-name-font-weight` | `600`     | The winning side's name                         |
| `--et-match-card-score-font-weight`       | `600`     | The scores                                      |
| `--et-match-card-outcome-font-weight`     | `700`     | The W/L/D letters                               |
| `--et-match-card-status-font-weight`      | `600`     | The live and cancelled tags                     |

The participant primitive has its own tokens, which apply wherever it is used standalone:

| Token                                            | Default             | What it sets                                         |
| ------------------------------------------------ | ------------------- | ---------------------------------------------------- |
| `--et-match-participant-emblem-size`             | `28px`              | The emblem frame                                     |
| `--et-match-participant-emblem-radius`           | `50%`               | The emblem frame's corner radius                     |
| `--et-match-participant-emblem-natural-radius`   | `10%`               | The image's corner radius with `emblemFit="natural"` |
| `--et-match-participant-emblem-background`       | 10 % surface tint   | The emblem frame's background                        |
| `--et-match-participant-emblem-border-width`     | `0px`               | The emblem frame's border                            |
| `--et-match-participant-emblem-border-color`     | surface border      | The emblem frame's border color                      |
| `--et-match-participant-tbd-emblem-border-width` | emblem border width | The empty frame of a participant still to be decided |
| `--et-match-participant-tbd-emblem-border-style` | `solid`             | Its border style, e.g. `dashed`                      |
| `--et-match-participant-gap`                     | `10px`              | Emblem-to-name gap                                   |
| `--et-match-participant-font-size`               | `14px`              | The name                                             |
| `--et-match-participant-flag-size`               | `16px`              | The country flag's width (4:3)                       |

Inside a card the first three are driven by the card's own density tokens, so set the card's when theming a card.

## Error codes

The match domain owns `ET4300`–`ET4399` - see
[error codes](/components/error-codes#match-et43xx).

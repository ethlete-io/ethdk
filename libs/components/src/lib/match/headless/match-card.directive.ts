import {
  booleanAttribute,
  computed,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { optionalBooleanAttribute } from '@ethlete/core';
import { format, isValid } from 'date-fns';
import { injectDateLocaleSignal } from '../../forms/date-time/date-time-formats';
import { isNativelyInteractiveElement } from '../match-interactive';
import { MatchEmblemFallback } from '../match-defaults';
import { MatchEmblemFit, MatchFlagPlacement } from '../match-participant.types';
import { injectMatchLabels, MatchLabels } from '../match-labels';
import { matchParticipantDisplayName } from '../match-participant-name';
import { NormalizedGameScore, NormalizedMatch } from '../match.types';
import { MATCH_CARD_TOKEN } from './match-card.tokens';

export const MATCH_CARD_SIZES = {
  /** Let the card's own width decide - the container-query default. */
  AUTO: 'auto',
  /** Always the dense row: short codes, no per-game breakdown. */
  COMPACT: 'compact',
  /** Always the featured card: big emblems, per-game breakdown, sides stacked. */
  EXPANDED: 'expanded',
  /** Always the wide row: the two sides face each other across the middle, results meeting in it. */
  WIDE: 'wide',
} as const;

export type MatchCardSize = (typeof MATCH_CARD_SIZES)[keyof typeof MATCH_CARD_SIZES];

/**
 * The kick-off format when none is given: the active locale's short date and short time. Deliberately
 * unambiguous rather than pretty - a match list spanning a season can't rely on "Sat 15:30".
 */
export const DEFAULT_MATCH_CARD_START_TIME_FORMAT = 'P p';

/** One side's headline value changing - a goal, a map win, a correction. */
export type MatchScoreChange = {
  side: 'home' | 'away';
  /** The value before, as it was on the match. */
  from: number | string | null;
  /** The value now. */
  to: number | string | null;
  /** How much it moved, when both values are numbers - `null` for anything else. */
  delta: number | null;
};

/** Both sides at once, since a corrected result can move both. */
type MatchScoreTransition = {
  home: MatchScoreChange | null;
  away: MatchScoreChange | null;
};

const NO_TRANSITION: MatchScoreTransition = { home: null, away: null };

const PENDING_MATCH: NormalizedMatch = {
  id: '',
  status: 'scheduled',
  startTime: null,
  home: null,
  away: null,
  homeScore: null,
  awayScore: null,
  resultKind: 'score',
  gameScores: null,
  winnerSide: null,
  label: null,
};

const scoreChange = ({ side, from, to }: Omit<MatchScoreChange, 'delta'>): MatchScoreChange => ({
  side,
  from,
  to,
  delta: typeof from === 'number' && typeof to === 'number' ? to - from : null,
});

/**
 * Headless match card: takes a {@link NormalizedMatch} and works out everything a card draws - the
 * score as one string, the kick-off in the active locale, who won, and the single composed name the
 * whole thing announces itself by.
 *
 * It imposes no template. Put it on the element that *is* the card, and read the state off it:
 *
 * @example
 * <a [match]="match()" [routerLink]="['/matches', match().id]" etMatchCard>
 *   <span>{{ card.homeName() }}</span>
 *   <span etMatchCardScore>{{ card.result() }}</span>
 *   <span>{{ card.awayName() }}</span>
 * </a>
 *
 * **One interactive element.** The accessible name lands on the host, so the host is what should be the
 * link or the button - `<a etMatchCard routerLink>`, or composed with
 * [`etQueryParamOverlayLink`](/components/overlay-openers) for a shareable detail overlay. Nothing
 * inside a card may be a second click target; an affordance that needs its own (a pin, a follow button)
 * belongs next to the card, not in it.
 */
@Directive({
  selector: '[etMatchCard]',
  exportAs: 'etMatchCard',
  providers: [{ provide: MATCH_CARD_TOKEN, useExisting: MatchCardDirective }],
  host: {
    '[attr.data-status]': 'match().status',
    '[attr.data-size]': 'size()',
    '[attr.data-result-kind]': 'match().resultKind',
    '[attr.data-winner]': 'isCancelled() ? null : match().winnerSide',
    '[attr.data-interactive]': 'isInteractive() ? "" : null',
    '[attr.data-hide-names]': 'hideNames() ? "" : null',
    '[attr.data-show-start-time]': 'showStartTime() ? "" : null',
    '[attr.data-loading]': 'loading() ? "" : null',
    '[attr.aria-busy]': 'loading() ? "true" : null',
    '[attr.aria-label]': 'accessibleName()',
    // A card that isn't a link is still one thing rather than six loose fragments - but an unlabelled
    // `div` can't carry a name, so it becomes a group. A link or button already has a role of its own.
    '[attr.role]': 'isInteractive() ? null : "group"',
  },
})
export class MatchCardDirective {
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private injectedLabels = injectMatchLabels();
  private dateLocale = injectDateLocaleSignal();

  /**
   * The match to draw, already normalized - see {@link NormalizedMatch} and the `integrations/` adapters.
   * `null` while it has not arrived; pair that with `loading`.
   */
  public matchInput = input<NormalizedMatch | null>(null, { alias: 'match' });

  /**
   * Draw a placeholder card while the match loads: `aria-busy`, the `loading` label as the accessible name,
   * and no participant, result or kick-off content. @default false
   */
  public loading = input(false, { transform: booleanAttribute });

  /**
   * Which layout to render. `auto` (the default) lets the card's own inline size decide via a container
   * query - dense row, then featured card, then wide row as it gets wider; the other three fix it, for
   * a consumer who wants the same card everywhere regardless of width.
   *
   * Only an explicit `compact` swaps participant names for their short codes - a text change can't come
   * out of a container query, so `auto` keeps full names and lets them ellipsize.
   *
   * @default 'auto'
   */
  public size = input<MatchCardSize>(MATCH_CARD_SIZES.AUTO);

  /** Show each participant's seeding position, when they have one. @default false */
  public showSeeds = input(false, { transform: booleanAttribute });

  /**
   * Draw emblems only, no names. For the densest cell there is - a bracket that has to fit six rounds on
   * a phone. The names stay in the card's accessible name and in each emblem's `alt`, so nothing is lost
   * to assistive tech; give participants an `emblem` before turning this on, or every row looks alike.
   *
   * @default false
   */
  public hideNames = input(false, { transform: booleanAttribute });

  /**
   * The date-fns format the kick-off is drawn in. `null` uses
   * {@link DEFAULT_MATCH_CARD_START_TIME_FORMAT}; a rail of today's matches usually wants just `'p'`.
   */
  public startTimeFormat = input<string | null>(null);

  /**
   * Keep the kick-off visible in the dense `compact` row, which otherwise drops the meta row. Only the
   * time comes back - the label and badges stay hidden. Uses `startTimeFormat`, so `'HH:mm'` works. Also
   * shown in the minimal (under 150px) density. @default false
   */
  public showStartTime = input(false, { transform: booleanAttribute });

  /**
   * Whether this card is a click target. `null` (the default) infers it from the host element, which is
   * right whenever the card is an `<a>` or `<button>`. Set it explicitly for a host that is interactive
   * some other way - a `<div>` wired to an overlay opener with its own `role` and `tabindex`.
   */
  public interactive = input<boolean | null, unknown>(null, { transform: optionalBooleanAttribute });

  /**
   * Animate the headline values when they change - the score ticker and the accent flash on the side that
   * scored. Only ever while the match is **live**: a finished score arriving with the page, or a corrected
   * result hours later, is not a moment worth animating.
   *
   * @default true
   */
  public animateScoreChanges = input(true, { transform: booleanAttribute });

  /** What stands in for a missing or failed emblem on both sides - see `MatchParticipantComponent.emblemFallback`. `null` takes the app-wide default. */
  public emblemFallback = input<MatchEmblemFallback | null>(null);

  /** How both sides' emblems fill their frame - see `MatchParticipantComponent.emblemFit`. `null` takes the app-wide default. */
  public emblemFit = input<MatchEmblemFit | null>(null);

  /** Where both sides' country flags go - see `MatchParticipantComponent.flagPlacement`. `null` takes the app-wide default. */
  public flagPlacement = input<MatchFlagPlacement | null>(null);

  /** Override this instance's strings - see {@link provideMatchLabels} for the app-wide version. */
  public labels = input<Partial<MatchLabels> | null>(null);

  /**
   * Fires whenever a headline value changes after the first render - the hook for the effects this library
   * deliberately doesn't ship (a sound, confetti, a toast). Both sides can fire from one update.
   */
  public scoreChange = output<MatchScoreChange>();

  /** The match in effect: the `match` input, or an empty scheduled match while there is none. */
  public match = computed(() => this.matchInput() ?? PENDING_MATCH);

  private badgeLabelsByElement = signal<ReadonlyMap<HTMLElement, () => string>>(new Map());

  /** The labels of the `etMatchCardBadge` badges inside the card, in document order. */
  public badgeLabels = computed(() =>
    [...this.badgeLabelsByElement().entries()]
      .sort(([a], [b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map(([, label]) => label()),
  );

  /** The strings in effect here: the injected label set with this instance's `labels` applied. */
  public resolvedLabels = computed<MatchLabels>(() => ({ ...this.injectedLabels(), ...this.labels() }));

  private readonly IS_NATIVELY_INTERACTIVE = isNativelyInteractiveElement(this.elementRef.nativeElement);

  /** Whether the card acts as a click target, and should therefore look and feel like one. */
  public isInteractive = computed(() => this.interactive() ?? this.IS_NATIVELY_INTERACTIVE);

  /** The match's `label`, or its `number` named by the `matchNumber` label, or `null`. */
  public label = computed(() => {
    const { label, number } = this.match();

    if (label) return label;

    return typeof number === 'number' ? this.resolvedLabels().matchNumber(number) : null;
  });

  public isLive = computed(() => this.match().status === 'live');
  public isFinished = computed(() => this.match().status === 'finished');
  public isScheduled = computed(() => this.match().status === 'scheduled');
  public isCancelled = computed(() => this.match().status === 'cancelled');

  /**
   * Whether participants render as short codes. Tied to an explicit `compact`, not to the rendered
   * width - see the `size` input.
   */
  public showsShortNames = computed(() => this.size() === MATCH_CARD_SIZES.COMPACT);

  /** The home side's name as it is announced: the full name, even where the card draws a code. */
  public homeName = computed(() =>
    matchParticipantDisplayName({ participant: this.match().home, side: 'home', labels: this.resolvedLabels() }),
  );

  /** The away side's name as it is announced. */
  public awayName = computed(() =>
    matchParticipantDisplayName({ participant: this.match().away, side: 'away', labels: this.resolvedLabels() }),
  );

  /** Whether the result is reported as W/L/D rather than as a pair of values. */
  public isOutcomeResult = computed(() => this.match().resultKind === 'outcome');

  /**
   * Whether the card draws the two headline values. The three result forms are mutually exclusive, so
   * this is false for an `outcome` match however many numbers happen to be on it.
   */
  public drawsScore = computed(
    () =>
      !this.loading() &&
      !this.isCancelled() &&
      !this.isOutcomeResult() &&
      this.match().homeScore !== null &&
      this.match().awayScore !== null,
  );

  /**
   * Whether the card draws W/L/D letters. Only once the match is over - before that an `outcome`
   * competition has nothing to say about it, and the kick-off carries the card instead.
   */
  public drawsOutcome = computed(() => !this.loading() && this.isOutcomeResult() && this.isFinished());

  /** The winning side's display name, or `null` while the match is undecided or drawn. */
  public winnerName = computed(() => {
    const winnerSide = this.match().winnerSide;

    if (!winnerSide) return null;

    return winnerSide === 'home' ? this.homeName() : this.awayName();
  });

  /**
   * Whether the drawn values should roll when they change. Live only: a finished score arriving with the
   * page is not a moment, and animating it would say one happened.
   */
  public animatesScoreChanges = computed(() => this.animateScoreChanges() && this.isLive());

  /** The home side's W/L/D letter, or `null` when outcomes aren't drawn or the match isn't over. */
  public homeOutcome = computed(() => this.outcomeFor('home'));

  /** The away side's W/L/D letter, or `null`. */
  public awayOutcome = computed(() => this.outcomeFor('away'));

  /**
   * What goes between the two sides where they face each other: the score separator once there is
   * something to separate, otherwise the `versus` label. Only drawn in the wide arrangement - stacked,
   * the two sides need nothing between them.
   */
  public separatorText = computed(() => {
    const labels = this.resolvedLabels();

    return this.drawsScore() || this.drawsOutcome() ? labels.scoreSeparator.trim() : labels.versus;
  });

  /**
   * How the match stands, as one announced string - `'2 : 1'`, `'3 : 0 points'`, `'FC Berlin won'`.
   * Composed by the `resultName` label, because what the two values *mean* varies per competition (see
   * `NormalizedMatchResultKind`), and because a match reported only as a win and a loss still has
   * an outcome to announce while having nothing to read. `null` while there is neither.
   */
  public result = computed(() => {
    const { homeScore, awayScore, resultKind } = this.match();
    const drawsScore = this.drawsScore();

    if (!drawsScore && !this.drawsOutcome()) return null;

    return this.resolvedLabels().resultName({
      home: drawsScore ? `${homeScore}` : null,
      away: drawsScore ? `${awayScore}` : null,
      kind: resultKind,
      winner: this.winnerName(),
      separator: this.resolvedLabels().scoreSeparator,
      labels: this.resolvedLabels(),
    });
  });

  /** The per-game breakdown of a series, or `null` for a single game. */
  public gameScores = computed(() => this.match().gameScores);

  /**
   * What changed since the last update, per side. A `linkedSignal` rather than an effect writing state:
   * the comparison *is* derived from the score pair, and the previous pair is the one thing a computed
   * cannot see on its own.
   *
   * The first render has no previous pair and therefore no changes - a list arriving with scores already
   * on it must not animate. Neither does a different match taking the card's place.
   */
  private scoreTransition = linkedSignal<
    { id: string; home: number | string | null; away: number | string | null },
    MatchScoreTransition
  >({
    source: () => ({ id: this.match().id, home: this.match().homeScore, away: this.match().awayScore }),
    computation: (source, previous) => {
      if (!previous || previous.source.id !== source.id) return NO_TRANSITION;

      return {
        home:
          source.home === previous.source.home
            ? null
            : scoreChange({ side: 'home', from: previous.source.home, to: source.home }),
        away:
          source.away === previous.source.away
            ? null
            : scoreChange({ side: 'away', from: previous.source.away, to: source.away }),
      };
    },
  });

  /** The kick-off in the active locale, or `null` when the match is unscheduled or its start time is invalid. */
  public formattedStartTime = computed(() => {
    const startTime = this.match().startTime;

    if (!startTime || !isValid(startTime)) return null;

    return format(startTime, this.startTimeFormat() ?? DEFAULT_MATCH_CARD_START_TIME_FORMAT, {
      locale: this.dateLocale() ?? undefined,
    });
  });

  /**
   * The whole card as one string, from the `matchName` label. This is the card's accessible name, which
   * is why nothing inside it needs one: a screen reader reads the match, not six unrelated fragments.
   */
  public accessibleName = computed(() =>
    this.loading()
      ? this.resolvedLabels().loading
      : this.resolvedLabels().matchName({
          home: this.homeName(),
          away: this.awayName(),
          result: this.result(),
          resultKind: this.match().resultKind,
          winner: this.winnerName(),
          startTime: this.formattedStartTime(),
          status: this.match().status,
          label: this.label(),
          badges: this.badgeLabels(),
          labels: this.resolvedLabels(),
        }),
  );

  constructor() {
    effect(() => {
      const transition = this.scoreTransition();

      untracked(() => {
        for (const change of [transition.home, transition.away]) {
          if (change) this.scoreChange.emit(change);
        }
      });
    });
  }

  /** @internal */
  public registerBadge(element: HTMLElement, label: () => string) {
    this.badgeLabelsByElement.update((badges) => new Map(badges).set(element, label));

    return () =>
      this.badgeLabelsByElement.update((badges) => {
        const next = new Map(badges);
        next.delete(element);
        return next;
      });
  }

  /** One game of the series, as the same `'13 : 11'` shape the headline score uses. */
  public gameScoreText({ home, away }: NormalizedGameScore) {
    return `${home}${this.resolvedLabels().scoreSeparator}${away}`;
  }

  /**
   * Derived rather than data: `winnerSide` already says who won, so a consumer never has to denormalize
   * that into two letters.
   */
  private outcomeFor(side: 'home' | 'away') {
    if (!this.drawsOutcome()) return null;

    const { winnerSide } = this.match();
    const labels = this.resolvedLabels();

    if (!winnerSide) return labels.outcomeDraw;

    return winnerSide === side ? labels.outcomeWin : labels.outcomeLoss;
  }
}

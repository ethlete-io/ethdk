import { Type } from '@angular/core';
import { BracketComponentOverrides } from './bracket-components';
import { BracketConfig, BracketLayoutConfig } from './bracket.config';
import { BracketLayoutSettings } from './bracket-grid';
import { BracketLabels } from './bracket-labels';
import {
  BracketDataLayout,
  TournamentMode,
  BracketComponents,
  BracketDrawing,
  ComputedBracketGrid,
  CreateBracketGridConfig,
  resolveBracketLayout as resolveBracketLayoutCore,
  Bracket,
  BracketRound,
  BracketRoundMapWithSwissData,
  BracketSwissColors,
} from '@ethlete/components/bracket';

/**
 * What {@link BracketLayout.drawEdges} gets to work with: the grid it is connecting and the resolved
 * settings of the host that built it.
 */
export type BracketDrawEdgesContext<TRoundData = unknown, TMatchData = unknown> = {
  grid: ComputedBracketGrid<TRoundData, TMatchData>;
  /** Every layout setting in effect on the host, resolved - inputs, config, density preset, defaults. */
  settings: BracketLayoutSettings;
  /** Unique per host instance - prefix any `id` the SVG mints (gradients) so two brackets can coexist. */
  idPrefix: string;
  /** The host's `swissColors` input, when set. Layouts that draw no swiss groups ignore it. */
  colors?: BracketSwissColors;
};

/**
 * A section a round renders under in `<et-bracket-rounds-list>` - the heading is `name`. Every round
 * whose section shares an `id` renders under one heading, placed where the first of them appears.
 */
export type BracketListSection = {
  id: string;
  name: string | null;
};

/**
 * Everything one way of drawing a bracket knows how to do, as a plain value: how to position the
 * matches into a grid and how to draw the lines between them, plus the optional hooks the rounds list
 * and the card resolution ask for.
 *
 * Register the layouts your app renders with `provideBracketConfig({ layouts: [...] })` (or hand them
 * to the `layouts` input) - each one comes from a factory like `singleEliminationBracketLayout()`.
 * **Only the factories you call end up in your bundle**; a source whose `mode` has no registered
 * layout throws `ET3413` rather than rendering wrong.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BracketLayout<TRoundData = any, TMatchData = any> = {
  /** Names the layout in errors and devtools - `'single-elimination-mirrored'`. */
  name: string;

  /**
   * The tournament mode this layout draws; what {@link resolveBracketLayout} keys on. Several layouts
   * may serve the same mode (`doubleEliminationBracketLayout()` and its mirrored variant) - the first
   * match in the registered array wins.
   */
  mode: TournamentMode;

  /** More tournament modes this layout draws - `swissBracketLayout()` draws `'swiss'` too. */
  extraModes?: readonly TournamentMode[];

  /**
   * How the engine orders and splits the rounds before this layout ever sees them - `'mirrored'` halves
   * each round up to the first one it cannot halve. An engine detail carried by the layout, not a
   * consumer knob.
   *
   * @internal
   */
  dataLayout: BracketDataLayout;

  /** Positions the linked bracket's rounds and matches into a grid of columns. */
  createGrid: (
    bracket: Bracket<TRoundData, TMatchData>,
    options: CreateBracketGridConfig,
    components: BracketComponents<TRoundData, TMatchData>,
    // eslint-disable-next-line max-params -- grid builder signature (data, options, components)
  ) => ComputedBracketGrid<TRoundData, TMatchData>;

  /**
   * Describes what goes between the cells - the connectors, and any group borders behind them - as data
   * the host renders with `@for`. See {@link BracketDrawing}: give an edge an `id` that survives a
   * re-layout, or it will be replaced instead of animated.
   */
  drawEdges: (context: BracketDrawEdgesContext<TRoundData, TMatchData>) => BracketDrawing;

  /**
   * Splits rounds into standings groups for `<et-bracket-rounds-list>` - a swiss round lists each
   * win/loss group under its own header. Layouts without groups leave this unset.
   */
  listGrouping?: (
    bracket: Bracket<TRoundData, TMatchData>,
  ) => BracketRoundMapWithSwissData<TRoundData, TMatchData> | null;

  /**
   * Sections a round under a heading in `<et-bracket-rounds-list>` - double elimination separates
   * upper bracket, lower bracket and finals. Unset renders every round under no heading.
   */
  listSection?: (
    round: BracketRound<TRoundData, TMatchData>,
    bracket: Bracket<TRoundData, TMatchData>,
    labels: BracketLabels,
    // eslint-disable-next-line max-params -- (round, bracket, labels) mirrors the list's question
  ) => BracketListSection;

  /**
   * Per-layout cards, sitting between the host's inputs and the app config: input → these →
   * {@link configComponents} → {@link defaultComponents} → `provideBracketConfig` components.
   */
  components?: BracketComponentOverrides<TRoundData, TMatchData>;

  /** The cards this layout reads from its own slot of the app config, e.g. `provideBracketConfig({ swiss })`. */
  configComponents?: (
    config: BracketConfig<TRoundData, TMatchData>,
  ) => BracketComponentOverrides<TRoundData, TMatchData> | undefined;

  /** The cards this layout draws when neither the host, the layout options nor its config slot name one. */
  defaultComponents?: BracketComponentOverrides<TRoundData, TMatchData>;

  /**
   * Draws the drawing's `rects` inside the bracket's `<svg>`: a component whose selector starts with `svg`, with a
   * `rects` input. Without one the host draws none.
   */
  rectsComponent?: Type<unknown>;

  /**
   * Styles-only components the host mounts (once, app-wide) while this layout renders - CSS only
   * brackets with this layout need, kept out of every other consumer's document.
   */
  styles?: readonly Type<unknown>[];

  /** Settings this layout defaults differently from the shipped defaults; the density preset and anything you set still win. */
  defaults?: BracketLayoutConfig;
};

/**
 * The layout drawing a source: the first registered layout whose `mode` matches. Throws `ET3413` when
 * none does - a bracket never silently renders a mode it was not given the code for.
 *
 * @internal
 */
export const resolveBracketLayout = <TRoundData, TMatchData>(
  layouts: readonly BracketLayout<TRoundData, TMatchData>[] | undefined,
  mode: TournamentMode,
): BracketLayout<TRoundData, TMatchData> => {
  return resolveBracketLayoutCore(layouts, mode);
};

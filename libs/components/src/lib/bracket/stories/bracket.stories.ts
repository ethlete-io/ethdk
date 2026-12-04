import { RoundStageStructureWithMatchesView } from '@ethlete/types';
import { componentWrapperDecorator, Meta, StoryFn } from '@storybook/angular';
import {
  BRACKET_DATA_LAYOUT,
  BRACKET_FINAL_ALIGNMENT,
  SWISS_BRACKET_ROUND_TYPE,
  TOURNAMENT_MODE,
} from '@ethlete/components/bracket';
import { BracketDataSource } from '../integrations/base';
import { generateBracketDataForEthlete } from '../integrations/ethlete';
import { StorybookBracketComponent } from './bracket-storybook.component';
import { ET_DUMMY_DATA_SWISS, ET_DUMMY_DATA_SWISS_NO_ELIMINATION } from './dummy-data';
import { generateDoubleEliminationBracket, generateSingleEliminationBracket } from './generate-bracket';

export default {
  title: 'Components/Sports/Bracket',
  component: StorybookBracketComponent,
  argTypes: {
    columnGap: { control: { type: 'number' } },
    columnWidth: { control: { type: 'number' } },
    matchHeight: { control: { type: 'number' } },
    roundHeaderHeight: { control: { type: 'number' } },
    lineStartingCurveAmount: { control: { type: 'number' } },
    lineEndingCurveAmount: { control: { type: 'number' } },
    disableJourneyHighlight: { control: { type: 'boolean' } },
    hideRoundHeaders: { control: { type: 'boolean' } },
    layout: {
      options: [BRACKET_DATA_LAYOUT.LEFT_TO_RIGHT, BRACKET_DATA_LAYOUT.MIRRORED],
      control: { type: 'select' },
    },
    lineDashArray: { control: { type: 'number' } },
    lineDashOffset: { control: { type: 'number' } },
    lineWidth: { control: { type: 'number' } },
    rowGap: { control: { type: 'number' } },
    finalColumnWidth: { control: { type: 'number' } },
    finalMatchHeight: { control: { type: 'number' } },
    rowRoundGap: { control: { type: 'number' } },
    roundHeaderGap: { control: { type: 'number' } },
    swissGroupPadding: { control: { type: 'number' } },
    showContinueElement: { control: { type: 'boolean' } },
    continueColumnWidth: { control: { type: 'number' } },
    continueElementHeight: { control: { type: 'number' } },
    continueLineDashArray: { control: { type: 'number' } },
    customFinalCard: { control: { type: 'boolean' } },
    roundHeaderLevel: { control: { type: 'number' } },
    withParticipantList: { control: { type: 'boolean' } },
    showSectionTitles: { control: { type: 'boolean' } },
    customSectionTitle: { control: { type: 'boolean' } },
    iconInCards: { control: { type: 'boolean' } },
    loading: { control: { type: 'boolean' } },
    finalAlignment: {
      options: [BRACKET_FINAL_ALIGNMENT.UPPER, BRACKET_FINAL_ALIGNMENT.CENTER],
      control: { type: 'select' },
    },
  },
  args: {
    columnGap: 60,
    columnWidth: 250,
    matchHeight: 75,
    roundHeaderHeight: 50,
    lineStartingCurveAmount: 10,
    lineEndingCurveAmount: 0,
    lineWidth: 2,
    lineDashArray: 0,
    lineDashOffset: 0,
    disableJourneyHighlight: false,
    layout: BRACKET_DATA_LAYOUT.LEFT_TO_RIGHT,
    hideRoundHeaders: false,
    rowGap: 30,
    finalColumnWidth: 400,
    finalMatchHeight: 200,
    rowRoundGap: 70,
    swissGroupPadding: 10,
    showContinueElement: false,
    continueColumnWidth: 250,
    continueElementHeight: 75,
    continueLineDashArray: 6,
    customFinalCard: false,
    roundHeaderLevel: 3,
    withParticipantList: false,
    showSectionTitles: false,
    customSectionTitle: false,
    iconInCards: false,
    loading: false,
    finalAlignment: BRACKET_FINAL_ALIGNMENT.UPPER,
  },
} as Meta<StorybookBracketComponent>;

const Template: StoryFn<StorybookBracketComponent> = (args) => ({ props: args });

export const SingleElimination = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(8),
  },
};

const LIVE_MATCH_ID = 'se-r1-m1';

const liveSemiFinalSource = (): BracketDataSource<null, null> => {
  const source = generateSingleEliminationBracket(8);

  return {
    ...source,
    matches: source.matches.map((match) => {
      if (match.id === LIVE_MATCH_ID) return { ...match, winner: null, status: 'pending' };
      if (match.roundId === 'se-r2') return { ...match, away: null, winner: null, status: 'pending' };

      return match;
    }),
  };
};

export const SingleEliminationLoading = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(8),
    loading: true,
  },
};

export const SingleEliminationLiveMatch = {
  render: Template,
  args: {
    source: liveSemiFinalSource(),
    liveMatchId: LIVE_MATCH_ID,
  },
};

export const SingleEliminationWithContinue = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(8),
    showContinueElement: true,
  },
};

export const DoubleElimination = {
  render: Template,
  args: {
    // Complete bracket: winners + losers brackets, grand final and its bracket-reset final.
    source: generateDoubleEliminationBracket({ participantCount: 8, includeFinal: true }),
  },
};

export const DoubleEliminationGrandFinalOnly = {
  render: Template,
  args: {
    // Grand final without a bracket-reset final - the reverse final is optional.
    source: generateDoubleEliminationBracket({ participantCount: 8, includeFinal: true, includeReverseFinal: false }),
  },
};

export const DoubleEliminationPartial = {
  render: Template,
  args: {
    // Truncated view of a larger tournament - the losers bracket runs one round longer, and a
    // third-place playoff is included.
    source: generateDoubleEliminationBracket({
      participantCount: 8,
      partial: true,
      includeFinal: true,
      includeThirdPlace: true,
    }),
  },
};

export const DoubleEliminationDelayedStart = {
  render: Template,
  args: {
    // The opening winners round isn't shown (bye / played elsewhere); the grid front-pads it.
    source: generateDoubleEliminationBracket({ participantCount: 8, omitFirstUpperRound: true, includeFinal: false }),
  },
};

export const DoubleEliminationWithContinue = {
  render: Template,
  args: {
    // No grand final - the winners of the last winners/losers rounds advance to a later stage.
    source: generateDoubleEliminationBracket({ participantCount: 8, includeFinal: false }),
    showContinueElement: true,
  },
};

/** Section titles stay at the inline start while the bracket scrolls sideways. */
export const DoubleEliminationSectionTitles = {
  render: Template,
  args: {
    source: generateDoubleEliminationBracket({ participantCount: 32, includeFinal: true }),
    showSectionTitles: true,
  },
};

/** A rule across every column of each section, set with `--et-bracket-section-title-rule-width`. */
export const DoubleEliminationSectionTitleRule = {
  render: Template,
  decorators: [
    componentWrapperDecorator(
      (story) =>
        `<div style="--et-bracket-section-title-rule-width: 2px; --et-bracket-section-title-rule-color: currentColor">${story}</div>`,
    ),
  ],
  args: {
    source: generateDoubleEliminationBracket({ participantCount: 16, includeFinal: true }),
    showSectionTitles: true,
  },
};

/** The grand final and the bracket reset centred between the upper and the lower bracket final. */
export const DoubleEliminationCenteredFinal = {
  render: Template,
  args: {
    source: generateDoubleEliminationBracket({ participantCount: 8, includeFinal: true }),
    finalAlignment: BRACKET_FINAL_ALIGNMENT.CENTER,
  },
};

const upperBracketOnlySource = () => {
  const source = generateDoubleEliminationBracket({ participantCount: 8, includeFinal: true });
  const rounds = source.rounds.filter((round) => round.type === 'upper-bracket');
  const roundIds = new Set(rounds.map((round) => round.id));

  return { ...source, rounds, matches: source.matches.filter((match) => roundIds.has(match.roundId)) };
};

/** A double elimination source filtered to its upper bracket draws that side as a single tree. */
export const DoubleEliminationUpperBracketOnly = {
  render: Template,
  args: {
    source: upperBracketOnlySource(),
    showSectionTitles: true,
  },
};

/** The same titles, drawn by a custom component bound through `sectionTitleComponent`. */
export const DoubleEliminationCustomSectionTitles = {
  render: Template,
  args: {
    source: generateDoubleEliminationBracket({ participantCount: 32, includeFinal: true }),
    showSectionTitles: true,
    customSectionTitle: true,
  },
};

/** Folded in half: rounds are drawn on both sides up to the first one that cannot be halved. */
export const MirroredSingleElimination = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(16),
    layout: BRACKET_DATA_LAYOUT.MIRRORED,
  },
};

/** A folded single elimination with a third place match, which sits under the final. */
export const MirroredSingleEliminationThirdPlace = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(16, true),
    layout: BRACKET_DATA_LAYOUT.MIRRORED,
  },
};

/**
 * A folded double elimination: two stacked blocks, the winners bracket above the losers bracket, each
 * folded around its own centre. The grand final and the bracket reset hang below the winners final, in
 * the same middle column the losers bracket converges on.
 */
export const MirroredDoubleElimination = {
  render: Template,
  args: {
    source: generateDoubleEliminationBracket({ participantCount: 32, includeFinal: true }),
    layout: BRACKET_DATA_LAYOUT.MIRRORED,
  },
};

/**
 * The stack with a losers bracket running one round longer than the winners bracket implies, plus a
 * third-place playoff below it - the blocks come out different widths, and the shorter one centres.
 */
export const MirroredDoubleEliminationPartial = {
  render: Template,
  args: {
    source: generateDoubleEliminationBracket({
      participantCount: 32,
      partial: true,
      includeFinal: true,
      includeThirdPlace: true,
    }),
    layout: BRACKET_DATA_LAYOUT.MIRRORED,
  },
};

/** Folded and compact: the two ways of making a bracket fit, together. */
export const MirroredCompact = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(16),
    layout: BRACKET_DATA_LAYOUT.MIRRORED,
    columnWidth: 140,
    matchHeight: 52,
    finalColumnWidth: 200,
    finalMatchHeight: 132,
    columnGap: 32,
    rowGap: 16,
  },
};

/**
 * Focus mode: the legend above the bracket drives `focusedParticipantId`, which is how touch and
 * keyboard users pin a journey. Escape, or a click past the cells, drops the pin.
 */
export const ParticipantFocus = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(8),
    withParticipantList: true,
  },
};

/** A card with an SVG icon inside it: journey dimming reaches the connector lines, not the icon. */
export const JourneyIconInCard = {
  render: Template,
  args: {
    source: generateSingleEliminationBracket(8),
    iconInCards: true,
    withParticipantList: true,
  },
};

export const Swiss = {
  render: Template,
  args: {
    source: generateBracketDataForEthlete(ET_DUMMY_DATA_SWISS as unknown as RoundStageStructureWithMatchesView[]),
  },
};

/** A swiss stage in `TOURNAMENT_MODE.SWISS`: every team plays every round and nobody is eliminated. */
export const SwissWithoutElimination = {
  render: Template,
  args: {
    source: {
      mode: TOURNAMENT_MODE.SWISS,
      rounds: ET_DUMMY_DATA_SWISS_NO_ELIMINATION.map((_, index) => ({
        id: `r${index}`,
        type: SWISS_BRACKET_ROUND_TYPE.SWISS,
        name: `Round ${index + 1}`,
        data: null,
      })),
      matches: ET_DUMMY_DATA_SWISS_NO_ELIMINATION.flatMap((matches, index) =>
        matches.map(([id, home, away, winner]) => ({
          id,
          roundId: `r${index}`,
          home,
          away,
          winner,
          status: 'completed' as const,
          data: null,
        })),
      ),
    } satisfies BracketDataSource<null, null>,
  },
};

import { Meta, StoryFn } from '@storybook/angular';
import { TOURNAMENT_MODE } from '@ethlete/components/bracket';
import { BRACKET_DEFAULT_CARDS } from '../bracket-default-cards';
import { BRACKET_DENSITY } from '../bracket-density';
import { BracketConfig, provideBracketConfig } from '../bracket.config';
import { doubleEliminationBracketLayout, singleEliminationBracketLayout, swissBracketLayout } from '../layouts';
import {
  StorybookBracketMatchGhostComponent,
  StorybookBracketSectionTitleGhostComponent,
} from './bracket-skeleton-ghost-components';
import { StorybookBracketSkeletonComponent } from './bracket-skeleton-storybook.component';

export default {
  title: 'Components/Sports/Bracket Skeleton',
  component: StorybookBracketSkeletonComponent,
  argTypes: {
    mode: {
      options: [TOURNAMENT_MODE.SINGLE_ELIMINATION, TOURNAMENT_MODE.DOUBLE_ELIMINATION, TOURNAMENT_MODE.SWISS],
      control: { type: 'inline-radio' },
    },
    participantCount: {
      if: { arg: 'mode', neq: TOURNAMENT_MODE.SWISS },
      options: [4, 8, 16, 32],
      control: { type: 'select' },
    },
    density: {
      options: [BRACKET_DENSITY.DEFAULT, BRACKET_DENSITY.COMPACT],
      control: { type: 'inline-radio' },
    },
    animated: { control: { type: 'boolean' } },
    loaded: { control: { type: 'boolean' } },
    showSectionTitles: { control: { type: 'boolean' } },
    showContinueElement: { control: { type: 'boolean' } },
    includeFinal: { control: { type: 'boolean' } },
  },
  args: {
    mode: TOURNAMENT_MODE.SINGLE_ELIMINATION,
    participantCount: 8,
    density: BRACKET_DENSITY.DEFAULT,
    animated: true,
    loaded: false,
    showSectionTitles: false,
    showContinueElement: false,
    includeFinal: true,
  },
} as Meta<StorybookBracketSkeletonComponent>;

const renderBracketSkeleton =
  (config: BracketConfig = {}): StoryFn<StorybookBracketSkeletonComponent> =>
  (args) => ({
    props: args,
    moduleMetadata: {
      providers: [
        provideBracketConfig({
          layouts: [singleEliminationBracketLayout(), doubleEliminationBracketLayout(), swissBracketLayout()],
          ...BRACKET_DEFAULT_CARDS,
          ...config,
        }),
      ],
    },
  });

const Template = renderBracketSkeleton();

export const SingleElimination = {
  render: Template,
};

export const DoubleElimination = {
  render: Template,
  args: {
    mode: TOURNAMENT_MODE.DOUBLE_ELIMINATION,
    showSectionTitles: true,
  },
};

const customGhostTemplate = renderBracketSkeleton({
  columnGap: 40,
  matchHeight: 82,
  finalMatchHeight: 82,
  finalColumnWidth: 250,
  finalMatchComponent: BRACKET_DEFAULT_CARDS.matchComponent,
  skeletonMatchComponent: StorybookBracketMatchGhostComponent,
  skeletonFinalMatchComponent: StorybookBracketMatchGhostComponent,
  skeletonSectionTitleComponent: StorybookBracketSectionTitleGhostComponent,
});

export const DoubleEliminationCustomGhosts = {
  render: customGhostTemplate,
  args: { ...DoubleElimination.args, participantCount: 4, animated: false },
};

export const DoubleEliminationCustomGhostsLoaded = {
  render: customGhostTemplate,
  args: { ...DoubleEliminationCustomGhosts.args, loaded: true },
};

export const DoubleEliminationContinue = {
  render: Template,
  args: {
    mode: TOURNAMENT_MODE.DOUBLE_ELIMINATION,
    includeFinal: false,
    showContinueElement: true,
  },
};

export const Swiss = {
  render: Template,
  args: {
    mode: TOURNAMENT_MODE.SWISS,
    density: BRACKET_DENSITY.COMPACT,
  },
};

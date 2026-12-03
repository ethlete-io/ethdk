import { Meta, StoryFn } from '@storybook/angular';
import { TOURNAMENT_MODE } from '@ethlete/components/bracket';
import { BRACKET_DENSITY } from '../bracket-density';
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
    useRegularFinalMatch: { control: { type: 'boolean' } },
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
    useRegularFinalMatch: false,
    includeFinal: true,
  },
} as Meta<StorybookBracketSkeletonComponent>;

const Template: StoryFn<StorybookBracketSkeletonComponent> = (args) => ({ props: args });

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

export const RegularFinal = {
  render: Template,
  args: {
    useRegularFinalMatch: true,
  },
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

import { Meta, StoryObj, moduleMetadata } from '@storybook/angular';
import { MatchParticipantStorybookComponent } from './match-participant-storybook.component';

export default {
  title: 'Components/Sports/Match participant',
  component: MatchParticipantStorybookComponent,
  decorators: [moduleMetadata({ imports: [MatchParticipantStorybookComponent] })],
  args: { surface: 'dark' },
  argTypes: { surface: { control: 'text' } },
} as Meta<MatchParticipantStorybookComponent>;

type Story = StoryObj<MatchParticipantStorybookComponent>;

export const Default: Story = {};

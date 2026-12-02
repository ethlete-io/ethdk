import { Meta, StoryFn, moduleMetadata } from '@storybook/angular';
import {
  KickPlayerSlotOverSheetStorybookComponent,
  KickPlayerSlotStorybookComponent,
  KickPlayerSlotTwoPipStorybookComponent,
  KickPlayerStorybookComponent,
} from './components';

export default {
  title: 'Components/Media/Stream/Kick',
  component: KickPlayerStorybookComponent,
  argTypes: {
    channel: { control: { type: 'text' } },
  },
  args: {
    channel: 'asmongold247',
  },
} as Meta<KickPlayerStorybookComponent>;

const Template: StoryFn<KickPlayerStorybookComponent> = (args) => ({
  props: args,
});

export const LiveStream = {
  render: Template,
};

const SlotTemplate: StoryFn<KickPlayerSlotStorybookComponent> = (args) => ({
  props: args,
  template: `<et-sb-kick-player-slot [channel]="channel" />`,
});

export const SlotPictureInPicture = {
  render: SlotTemplate,
  decorators: [moduleMetadata({ imports: [KickPlayerSlotStorybookComponent] })],
  args: { channel: 'xqc' },
};

export const SlotPictureInPictureOverSheet = {
  render: (args: { channel: string }) => ({
    props: args,
    template: `<et-sb-kick-player-slot-over-sheet [channel]="channel" />`,
  }),
  decorators: [moduleMetadata({ imports: [KickPlayerSlotOverSheetStorybookComponent] })],
  args: { channel: 'xqc' },
};

export const SlotTwoPictureInPictureWindows = {
  render: () => ({ template: `<et-sb-kick-player-slot-two-pip />` }),
  decorators: [moduleMetadata({ imports: [KickPlayerSlotTwoPipStorybookComponent] })],
};

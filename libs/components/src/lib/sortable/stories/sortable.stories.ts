import { Meta, StoryObj } from '@storybook/angular';
import { SortableInDialogStorybookComponent } from './sortable-in-dialog-storybook.component';
import { SortableStorybookComponent } from './sortable-storybook.component';

export default {
  title: 'Components/Data display/Sortable',
  component: SortableStorybookComponent,
  args: { disabled: false, handle: false, divider: false, scrollBox: false, pageSpace: 0, surface: 'dark' },
  argTypes: { surface: { control: 'inline-radio', options: ['dark', 'light'] } },
} as Meta<SortableStorybookComponent>;

type Story = StoryObj<SortableStorybookComponent>;

export const Default: Story = {};

export const Handle: Story = { args: { handle: true } };

export const Disabled: Story = { args: { disabled: true, handle: true } };

export const RowsBetween: Story = { args: { divider: true } };

export const ScrollBox: Story = { args: { scrollBox: true } };

export const InDialog: StoryObj<SortableInDialogStorybookComponent> = {
  render: () => ({
    template: '<et-sb-sortable-in-dialog />',
    moduleMetadata: { imports: [SortableInDialogStorybookComponent] },
  }),
};

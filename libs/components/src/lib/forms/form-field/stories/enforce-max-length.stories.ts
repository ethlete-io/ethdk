import { Meta, moduleMetadata, StoryObj } from '@storybook/angular';
import { EnforceMaxLengthStorybookComponent } from './enforce-max-length-storybook.component';

export default {
  title: 'Components/Forms/Enforce Max Length',
  component: EnforceMaxLengthStorybookComponent,
  decorators: [moduleMetadata({ imports: [EnforceMaxLengthStorybookComponent] })],
  argTypes: { enforceMaxLength: { control: 'boolean' } },
  args: { enforceMaxLength: true },
} as Meta<EnforceMaxLengthStorybookComponent>;

type Story = StoryObj<EnforceMaxLengthStorybookComponent>;

export const Default: Story = {};

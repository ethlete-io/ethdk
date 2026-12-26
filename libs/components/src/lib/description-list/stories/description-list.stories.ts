import { Meta, moduleMetadata, StoryObj } from '@storybook/angular';
import { DescriptionListStorybookComponent } from './description-list-storybook.component';

export default {
  title: 'Components/Data display/Description list',
  component: DescriptionListStorybookComponent,
  decorators: [moduleMetadata({ imports: [DescriptionListStorybookComponent] })],
  args: { variant: 'inline', firstTerm: 'Name' },
  argTypes: { variant: { control: 'select', options: ['inline', 'stacked'] }, firstTerm: { control: 'text' } },
} as Meta<DescriptionListStorybookComponent>;

type Story = StoryObj<DescriptionListStorybookComponent>;

export const Default: Story = {};

export const Stacked: Story = {
  args: { variant: 'stacked' },
};

export const LongTerm: Story = {
  args: { firstTerm: 'Person to contact about invoices and overdue payments' },
};

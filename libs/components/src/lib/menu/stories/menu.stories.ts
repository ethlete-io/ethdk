import { Meta, StoryObj, moduleMetadata } from '@storybook/angular';
import {
  MenuContextStorybookComponent,
  MenuDialogStorybookComponent,
  MenuDisabledItemsStorybookComponent,
  MenuLoadingStorybookComponent,
  MenuScaledHostStorybookComponent,
  MenuStorybookComponent,
} from './components';

export default {
  title: 'Components/Overlays/Menu',
  component: MenuStorybookComponent,
  decorators: [
    moduleMetadata({
      imports: [
        MenuStorybookComponent,
        MenuContextStorybookComponent,
        MenuDialogStorybookComponent,
        MenuDisabledItemsStorybookComponent,
        MenuLoadingStorybookComponent,
        MenuScaledHostStorybookComponent,
      ],
    }),
  ],
  args: {
    placement: 'auto',
    hoverOpen: true,
    disabled: false,
    arrow: true,
  },
  argTypes: {
    placement: {
      control: 'radio',
      options: ['auto', 'bottom-start', 'bottom-end', 'top-start', 'top-end', 'right-start', 'left-start'],
    },
    hoverOpen: { control: 'boolean' },
    disabled: { control: 'boolean' },
    arrow: { control: 'boolean' },
  },
} as Meta<MenuStorybookComponent>;

type Story = StoryObj<MenuStorybookComponent>;

export const Default: Story = {};

export const WithoutHoverOpen: Story = {
  args: {
    hoverOpen: false,
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
  },
};

export const ContextMenu: Story = {
  render: () => ({
    template: `<et-sb-menu-context />`,
  }),
};

export const MenuToDialog: Story = {
  render: () => ({
    template: `<et-sb-menu-dialog />`,
  }),
};

export const LoadingItem: Story = {
  render: () => ({
    template: `<et-sb-menu-loading />`,
  }),
};

export const DisabledItems: Story = {
  render: () => ({
    template: `<et-sb-menu-disabled-items />`,
  }),
};

export const InScaledContainer: Story = {
  render: () => ({
    template: `<et-sb-menu-scaled-host />`,
  }),
};

export const Rtl: Story = {
  beforeEach: () => {
    document.documentElement.dir = 'rtl';
    return () => document.documentElement.removeAttribute('dir');
  },
};

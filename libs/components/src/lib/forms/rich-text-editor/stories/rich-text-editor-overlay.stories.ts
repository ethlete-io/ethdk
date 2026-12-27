import { applicationConfig, Meta, moduleMetadata, StoryObj } from '@storybook/angular';
import { provideOverlay } from '../../../overlay/overlay.imports';
import { RichTextEditorOverlayStorybookComponent } from './rich-text-editor-overlay-storybook.component';

export default {
  title: 'Components/Forms/Rich Text Editor/In Overlay',
  component: RichTextEditorOverlayStorybookComponent,
  decorators: [
    moduleMetadata({ imports: [RichTextEditorOverlayStorybookComponent] }),
    applicationConfig({ providers: [provideOverlay()] }),
  ],
} as Meta<RichTextEditorOverlayStorybookComponent>;

type Story = StoryObj<RichTextEditorOverlayStorybookComponent>;

/** The editor in the body of a dialog, a side sheet and an anchored dialog. */
export const Default: Story = {};

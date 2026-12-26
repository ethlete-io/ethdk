import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { applicationConfig, Meta, moduleMetadata, StoryObj } from '@storybook/angular';
import { richTextEditorImageDemoInterceptor } from './rich-text-editor-image-demo.utils';
import {
  RichTextEditorImageFailureStorybookComponent,
  RichTextEditorImageStorybookComponent,
} from './rich-text-editor-image-storybook.component';
import {
  FormFieldRichTextEditorMinimalStorybookComponent,
  FormFieldRichTextEditorPromptLinkStorybookComponent,
  FormFieldRichTextEditorStorybookComponent,
} from './rich-text-editor-storybook.component';

const STORED_HTML =
  '<h2 style="text-align: center">Season report</h2>' +
  '<p>Written by the <span style="color: #c2410c">home team</span> with <b>bold</b>, <i>italic</i> and <span style="background-color: #fde68a; color: #1f2937">marked</span> words.</p>' +
  '<p><br></p>' +
  '<blockquote>A quoted line from the coach.</blockquote>' +
  '<table style="width: 100%"><tbody><tr><th style="text-align: left">Team</th><th style="text-align: right">Points</th></tr>' +
  '<tr><td>Berlin</td><td style="text-align: right">42</td></tr><tr><td colspan="2" style="text-align: center">More teams follow</td></tr></tbody></table>' +
  '<p style="text-align: right">The last line is right-aligned.</p>';

export default {
  title: 'Components/Forms/Rich Text Editor',
  component: FormFieldRichTextEditorStorybookComponent,
  decorators: [
    // The image stories upload through a query; the interceptor fakes that endpoint in-browser.
    applicationConfig({ providers: [provideHttpClient(withInterceptors([richTextEditorImageDemoInterceptor]))] }),
    moduleMetadata({ imports: [FormFieldRichTextEditorStorybookComponent] }),
  ],
  argTypes: {
    appearance: { control: 'select', options: ['box', 'underline'] },
    fill: { control: 'select', options: ['transparent', 'filled', 'sunken'] },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    labelMode: { control: 'select', options: ['static', 'inline'] },
    label: { control: 'text' },
    placeholder: { control: 'text' },
    hint: { control: 'text' },
    value: { control: 'text' },
    valueFormat: { control: 'select', options: ['markdown', 'html'] },
    disabled: { control: 'boolean' },
    required: { control: 'boolean' },
    color: { control: 'select', options: ['brand', 'danger', 'success', 'warning', 'neutral'] },
  },
  args: {
    appearance: 'box',
    fill: 'transparent',
    size: 'md',
    labelMode: 'static',
    label: 'Description',
    placeholder: 'Write something…',
    hint: '',
    value: '',
    valueFormat: 'markdown',
    disabled: false,
    required: false,
    color: 'brand',
  },
} as Meta<FormFieldRichTextEditorStorybookComponent>;

type Story = StoryObj<FormFieldRichTextEditorStorybookComponent>;

export const Default: Story = {};

export const WithMarkdown: Story = {
  args: {
    value:
      '# Main heading\n\nA short intro with **bold**, *italic* and ~~strikethrough~~.\n\n## A subheading\n\n- First item\n- Second item\n\n> A quoted line from the coach.\n> > And a nested quote.\n\n```\nconst goals = 3;\nif (goals > 2) win();\n```\n\nA [link](https://example.com) too.',
  },
};

export const WithTableAndAlignment: Story = {
  args: {
    tools: [
      'heading',
      'divider',
      'bold',
      'italic',
      'underline',
      'strike',
      'divider',
      'bulletedList',
      'numberedList',
      'divider',
      'align',
      'table',
    ],
    value:
      '<h2 style="text-align: center">Standings</h2>\n\n| Team | Points |\n| --- | --- |\n| Berlin | 42 |\n| Hamburg | 39 |\n\n<p style="text-align: right">A right-aligned paragraph after the table.</p>',
  },
};

/** The value is HTML: what an app has stored for years stays as it is, also through an edit. */
export const HtmlValue: Story = {
  args: { ...WithTableAndAlignment.args, valueFormat: 'html', value: STORED_HTML },
};

/** The opt-in image tool: pick, paste or drop an image, uploaded through a query with live progress. */
export const Images: { render: () => { template: string }; decorators: unknown[] } = {
  render: () => ({ template: `<et-sb-rich-text-editor-image />` }),
  decorators: [moduleMetadata({ imports: [RichTextEditorImageStorybookComponent] })],
};

/** The same tool against an endpoint that always fails - the placeholder shows it, then removes itself. */
export const ImageUploadFailure: { render: () => { template: string }; decorators: unknown[] } = {
  render: () => ({ template: `<et-sb-rich-text-editor-image-failure />` }),
  decorators: [moduleMetadata({ imports: [RichTextEditorImageFailureStorybookComponent] })],
};

/** Without `provideRichTextEditorLinkEditor()` the link tool falls back to the browser's `prompt()`. */
export const LinkPromptFallback: { render: () => { template: string }; decorators: unknown[] } = {
  render: () => ({ template: `<et-sb-form-field-rich-text-editor-prompt-link />` }),
  decorators: [moduleMetadata({ imports: [FormFieldRichTextEditorPromptLinkStorybookComponent] })],
};

/** With no tool providers: marks and lists only - the configuration that ships the fewest bytes. */
export const Minimal: { render: () => { template: string }; decorators: unknown[] } = {
  render: () => ({ template: `<et-sb-form-field-rich-text-editor-minimal />` }),
  decorators: [moduleMetadata({ imports: [FormFieldRichTextEditorMinimalStorybookComponent] })],
};

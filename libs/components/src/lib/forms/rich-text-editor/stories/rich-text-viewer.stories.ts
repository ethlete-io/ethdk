import { Meta, moduleMetadata, StoryObj } from '@storybook/angular';
import {
  RichTextViewerBesideEditorStorybookComponent,
  RichTextViewerStorybookComponent,
} from './rich-text-viewer-storybook.component';

const SAMPLE =
  '# Match report\n\nA short intro with **bold**, *italic*, <u>underline</u>, ~~strikethrough~~ and `inline code`, written by {{field:firstName}} for {{field:club}}.\n\n## Highlights\n\n- First half\n  - Early goal\n- Second half\n\n1. Kick-off\n2. Final whistle\n\n> A quoted line from the coach.\n\n```\nconst goals = 3;\n```\n\n| Team | Goals |\n| :--- | ---: |\n| Home | 3 |\n| Away | 1 |\n\nRead more on [the club site](https://example.com).\n\nRaw HTML stays text: <script>alert(1)</script>';

const STORED_HTML =
  '<h2 style="text-align: center">Season report</h2>' +
  '<p>Written by the <span style="color: #c2410c">home team</span> with <b>bold</b>, <i>italic</i> and <span style="background-color: #fde68a; color: #1f2937">marked</span> words.</p>' +
  '<p><br></p>' +
  '<blockquote>A quoted line from the coach.</blockquote>' +
  '<table style="width: 100%"><tbody><tr><th style="text-align: left">Team</th><th style="text-align: right">Points</th></tr>' +
  '<tr><td>Berlin</td><td style="text-align: right">42</td></tr><tr><td colspan="2" style="text-align: center">More teams follow</td></tr></tbody></table>' +
  '<p style="text-align: right">The last line is right-aligned.</p>';

export default {
  title: 'Components/Forms/Rich Text Viewer',
  component: RichTextViewerStorybookComponent,
  decorators: [
    moduleMetadata({ imports: [RichTextViewerStorybookComponent, RichTextViewerBesideEditorStorybookComponent] }),
  ],
  argTypes: {
    value: { control: 'text' },
    valueFormat: { control: 'select', options: ['markdown', 'html'] },
  },
  args: {
    value: SAMPLE,
    valueFormat: 'markdown',
  },
} as Meta<RichTextViewerStorybookComponent>;

type Story = StoryObj<RichTextViewerStorybookComponent>;

export const Default: Story = {};

/** Stored HTML, sanitized and shown with its own alignment, colours and table. */
export const HtmlValue: Story = { args: { value: STORED_HTML, valueFormat: 'html' } };

export const BesideEditor: StoryObj<RichTextViewerBesideEditorStorybookComponent> = {
  render: (args) => ({
    props: args,
    template: `<et-sb-rich-text-viewer-beside-editor [value]="value" />`,
  }),
  args: {
    value: SAMPLE.replace(/\{\{field:(\w+)\}\}/g, '$1'),
  },
};

import { Component, signal, ViewEncapsulation } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import {
  FORM_FIELD_IMPORTS,
  provideRichTextEditorAlignmentTool,
  provideRichTextEditorDefaultTools,
  provideRichTextEditorFloatingToolbar,
  provideRichTextEditorLinkEditor,
  provideRichTextEditorTableTool,
  RICH_TEXT_EDITOR_IMPORTS,
  RichTextViewerComponent,
} from '@ethlete/components';

const INITIAL = `# Initial content

Some **bold** and a [link](https://example.com).

| Left | Right |
| :--- | ----: |
| a    | b     |
`;

// eslint-disable-next-line ethlete/no-csp-unsafe -- shows that the SDK writes such a style without a violation
const INITIAL_HTML = '<p style="text-align: center">Centred</p><p><span style="color: #ff0000">Red</span></p>';

@Component({
  selector: 'app-rich-text',
  template: `
    <et-form-field>
      <et-label>Body</et-label>
      <et-rich-text-editor [formField]="editorForm.body" data-testid="editor" />
    </et-form-field>

    <et-rich-text-editor
      [formField]="editorForm.html"
      valueFormat="html"
      aria-label="Stored"
      data-testid="html-editor"
    />
    <et-rich-text-viewer [value]="editorForm.html().value()" valueFormat="html" data-testid="html-viewer" />
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [FORM_FIELD_IMPORTS, RICH_TEXT_EDITOR_IMPORTS, RichTextViewerComponent, FormField],
  providers: [
    provideRichTextEditorDefaultTools(),
    provideRichTextEditorAlignmentTool(),
    provideRichTextEditorTableTool(),
    provideRichTextEditorLinkEditor(),
    provideRichTextEditorFloatingToolbar(),
  ],
})
export class RichTextRouteComponent {
  protected editorForm = form(signal({ body: INITIAL, html: INITIAL_HTML }));
}

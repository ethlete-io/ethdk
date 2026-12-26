import { DOCUMENT } from '@angular/common';
import { Component, computed, effect, ElementRef, inject, input, ViewEncapsulation } from '@angular/core';
import { injectRenderer, injectStyleManager, markdownToHtml, sanitizeRichTextHtml } from '@ethlete/core';
import { RichTextValueFormat, writeStyledHtml } from './headless/internals/rich-text-editor-html-value';
import { mountRichTextContentStyles } from './rich-text-content-styles.component';
import { RICH_TEXT_EDITOR_TOKEN_CODEC } from './rich-text-editor-token-codec.token';
import { RichTextEditorImageStylesComponent } from './tools/rich-text-editor-image-styles.component';
import { RichTextEditorTableStylesComponent } from './tools/rich-text-editor-table-styles.component';

/**
 * Renders a stored `et-rich-text-editor` value read-only, styled like the editor's content area,
 * without loading the editor. Raw HTML in a Markdown value is escaped, an HTML value is sanitized,
 * and unsafe link and image URLs are dropped. Provide `provideRichTextEditorTokenRendering(triggers)` to show `{{type:id}}`
 * tokens as chips.
 *
 * ```html
 * <et-rich-text-viewer [value]="article.body" />
 * ```
 */
@Component({
  selector: 'et-rich-text-viewer',
  template: '',
  styleUrl: './rich-text-viewer.component.css',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'et-rich-text-viewer et-rte-content',
  },
})
export class RichTextViewerComponent {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private document = inject(DOCUMENT);
  private renderer = injectRenderer();
  private styleManager = injectStyleManager();
  private tokenCodec = inject(RICH_TEXT_EDITOR_TOKEN_CODEC, { optional: true });

  /** The value an `et-rich-text-editor` produced. */
  public value = input<string | null | undefined>('');

  /** The format of `value`, the same as on the editor that produced it. */
  public valueFormat = input<RichTextValueFormat>('markdown');

  private html = computed(() => {
    const value = this.value() ?? '';
    const html =
      this.valueFormat() === 'html'
        ? sanitizeRichTextHtml(value, { document: this.document })
        : markdownToHtml(value, { verbatim: this.tokenCodec?.markdownPattern });

    return this.tokenCodec ? this.tokenCodec.render(html) : html;
  });

  constructor() {
    mountRichTextContentStyles();

    effect((onCleanup) => {
      const html = this.html();
      const host = this.host.nativeElement;

      if (html.includes('<table')) this.styleManager.mount(RichTextEditorTableStylesComponent);
      if (html.includes('<img')) this.styleManager.mount(RichTextEditorImageStylesComponent);

      writeStyledHtml(host, { html, renderer: this.renderer });
      const teardown = this.tokenCodec?.hydrate(host);

      if (teardown) onCleanup(teardown);
    });
  }
}

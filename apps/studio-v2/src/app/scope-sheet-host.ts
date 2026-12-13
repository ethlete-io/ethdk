import { DOCUMENT } from '@angular/common';
import { CSP_NONCE, inject, Injectable, RendererFactory2 } from '@angular/core';
import { scopeSheetsOf } from './scope-sheets.mjs';

/** One `<style>` per distinct scope rules for every cell: a sheet per cell made each new cell restyle the whole page. */
@Injectable({ providedIn: 'root' })
export class ScopeSheets {
  private document = inject(DOCUMENT);
  private nonce = inject(CSP_NONCE, { optional: true });
  private renderer = inject(RendererFactory2).createRenderer(null, null);

  /** The sheet for `rules`; set its id as the scope root's scope-sheet attribute and release it with the root. */
  share = scopeSheetsOf((css) => {
    const style = this.renderer.createElement('style');

    if (this.nonce) this.renderer.setAttribute(style, 'nonce', this.nonce);
    this.renderer.appendChild(style, this.renderer.createText(css));
    this.renderer.appendChild(this.document.body, style);

    return () => this.renderer.removeChild(this.document.body, style);
  });
}

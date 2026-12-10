import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { injectRenderer, signalElementMutations } from '@ethlete/core';
import { forceStyleElements } from '../forced-styles';
import { CaseInteraction, drawingChildrenOf, forceCaseInteraction } from './case-interaction';

@Directive({ selector: '[etPreviewCaseInteraction]' })
export class PreviewCaseInteractionDirective {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private renderer = injectRenderer();
  public etPreviewCaseInteraction = input.required<CaseInteraction | null>();

  private mutations = signalElementMutations(this.host, { subtree: true, childList: true });

  constructor() {
    effect((onCleanup) => {
      const interaction = this.etPreviewCaseInteraction();
      if (!interaction) return;

      this.mutations();
      // eslint-disable-next-line ethlete/no-dom-query -- Angular view queries cannot reach into DirectionCell's private view.
      const scope = this.host.nativeElement.querySelector('[data-direction-root]');
      const root = scope && drawingChildrenOf(scope)[0];
      if (!root) return;

      forceStyleElements(root);
      onCleanup(forceCaseInteraction({ root, interaction, renderer: this.renderer.renderer }));
    });
  }
}

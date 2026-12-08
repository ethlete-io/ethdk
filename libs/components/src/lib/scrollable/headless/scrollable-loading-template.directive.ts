import { Directive, TemplateRef, computed, inject, input, numberAttribute } from '@angular/core';
import { ScrollableDirective } from './scrollable.directive';

/**
 * Provides the placeholder template an `et-scrollable` repeats while it loads more items.
 */
@Directive({
  selector: 'ng-template[etScrollableLoadingTemplate]',
})
export class ScrollableLoadingTemplateDirective {
  private scrollable = inject(ScrollableDirective, { optional: true });

  private templateRef = inject(TemplateRef);
  public repeatContentCount = input(1, { transform: numberAttribute });
  public repeat = computed(() => Array.from({ length: this.repeatContentCount() }));

  constructor() {
    this.scrollable?.loadingTemplateRef.set({
      templateRef: this.templateRef,
      repeat: this.repeat,
    });
  }
}

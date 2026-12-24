import { DestroyRef, Directive, inject } from '@angular/core';
import { injectHostElement } from '@ethlete/core';
import { TreeNodeDirective } from './tree-node.directive';

/**
 * Marks the expand/collapse marker of an `etTreeNode` row, the part that `markerExpandsOnly` applies to.
 * `et-tree-marker` already carries it.
 *
 * @example
 * <div [row]="row" etTreeNode>
 *   <span etTreeNodeMarker aria-hidden="true">▸</span>
 *   {{ row.node.label }}
 * </div>
 */
@Directive({
  selector: '[etTreeNodeMarker]',
  exportAs: 'etTreeNodeMarker',
})
export class TreeNodeMarkerDirective {
  constructor() {
    const node = inject(TreeNodeDirective, { optional: true });

    if (!node) return;

    const hostElement = injectHostElement();

    node.markerElement.set(hostElement);

    inject(DestroyRef).onDestroy(() => {
      if (node.markerElement() === hostElement) {
        node.markerElement.set(null);
      }
    });
  }
}

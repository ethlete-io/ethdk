import {
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  TemplateRef,
  untracked,
  ViewContainerRef,
} from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { FreeNode } from './free-section';

type RawNode = Extract<FreeNode, { kind: 'raw' }>;

/** Renders a free page's own element (`raw` node) as itself, right after its anchor, with the directive's template as its content. */
@Directive({ selector: '[etFreeElement]' })
export class FreeElementDirective {
  private renderer = injectRenderer();
  private anchor = inject<ElementRef<Comment>>(ElementRef);
  private container = inject(ViewContainerRef);
  private template = inject(TemplateRef);
  public node = input.required<RawNode>({ alias: 'etFreeElement' });
  private element: HTMLElement | null = null;

  public constructor() {
    effect(() => {
      const node = this.node();
      untracked(() => this.render(node));
    });
    inject(DestroyRef).onDestroy(() => this.remove());
  }

  private render(node: RawNode) {
    this.container.clear();
    this.remove();
    const anchor = this.anchor.nativeElement;
    const parent = this.renderer.parentNode(anchor);
    if (!parent) return;
    const element = this.renderer.createElement(node.tag as 'div', node.namespace) as HTMLElement;
    for (const [name, value] of node.attributes) this.renderer.setAttribute(element, name, value);
    this.renderer.insertBefore(parent, element, this.renderer.nextSibling(anchor));
    this.element = element;
    // Angular inserts a view's later nodes into the parent of its anchors, so the moved nodes take their siblings with them.
    for (const child of this.container.createEmbeddedView(this.template).rootNodes as Node[]) {
      this.renderer.appendChild(element, child);
    }
  }

  private remove() {
    const parent = this.element && this.renderer.parentNode(this.element);
    if (this.element && parent) this.renderer.removeChild(parent, this.element);
    this.element = null;
  }
}

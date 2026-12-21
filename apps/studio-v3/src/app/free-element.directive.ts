import {
  afterEveryRender,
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

/** Renders a free page's own element (`raw` node) as itself, right after its anchor, with the directive's template as its content. It follows the anchor into and out of the DOM, as an anchor projected into a template of an SDK part is attached only while that template shows. */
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
    afterEveryRender(() => {
      const attached = !!this.renderer.parentNode(this.anchor.nativeElement);
      if (attached && !this.element) {
        this.render(this.node());
        this.container.get(0)?.detectChanges();
      } else if (!attached && this.element) this.remove();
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
    this.renderer.setAttribute(element, 'data-free-el', '');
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

/* eslint-disable ethlete/no-dom-query -- the shown part is placed by the agent's own markup; no Angular query sees it */
import { computed, DestroyRef, Directive, effect, ElementRef, inject, input, signal } from '@angular/core';
import { injectRenderer, signalElementMutations } from '@ethlete/core';
import { PartState } from '../app/canvas-layout';

/** The button that is the part a frame shows alone, not one of the page around it or inside another part. */
const SHOWN_BUTTON =
  '[data-studio-part-ground] > [data-part-id][et-button]:not([data-studio-part-ground], [data-studio-part-beside])';

/** Marks a frame with the state its part shows. Hover and focus are forced from outside through the mark; disabled is set here, as the attributes an SDK button has with `[disabled]="true"`. */
@Directive({
  selector: '[etFramePartState]',
  host: { '[attr.data-part-state]': 'etFramePartState()' },
})
export class FramePartStateDirective {
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private renderer = injectRenderer();
  public etFramePartState = input.required<PartState | null>();
  private isMarked = computed(() => this.etFramePartState() !== null);
  private button = signal<HTMLElement | null>(null);
  /** The button whose hover or focus must be forced from outside. */
  public forcedButton = computed(() => (this.etFramePartState() === 'disabled' ? null : this.button()));
  private disabled: { button: HTMLElement; restore: () => void } | null = null;

  public constructor() {
    const mutations = signalElementMutations(
      computed(() => (this.isMarked() ? this.elementRef : null)),
      {
        subtree: true,
        childList: true,
        attributeFilter: ['data-studio-part-ground', 'data-studio-part-beside', 'disabled', 'aria-disabled'],
      },
    );
    effect(() => {
      mutations();
      const state = this.etFramePartState();
      const button = state ? this.elementRef.nativeElement.querySelector<HTMLElement>(SHOWN_BUTTON) : null;
      this.button.set(button);
      this.disable(state === 'disabled' ? button : null);
    });
    inject(DestroyRef).onDestroy(() => this.disable(null));
  }

  private disable(button: HTMLElement | null) {
    if (this.disabled && this.disabled.button !== button) {
      this.disabled.restore();
      this.disabled = null;
    }
    if (!button) return;
    const wanted: Record<string, string> = {
      ...(button.tagName === 'BUTTON' ? { disabled: '' } : { tabindex: '-1' }),
      'aria-disabled': 'true',
    };
    const before = Object.keys(wanted).map((name) => [name, button.getAttribute(name)] as const);
    this.disabled ??= {
      button,
      restore: () => {
        for (const [name, value] of before) {
          if (value === null) this.renderer.removeAttribute(button, name);
          else this.renderer.setAttribute(button, name, value);
        }
      },
    };
    for (const [name, value] of Object.entries(wanted)) {
      if (button.getAttribute(name) !== value) this.renderer.setAttribute(button, name, value);
    }
  }
}

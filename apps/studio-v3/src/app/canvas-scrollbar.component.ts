import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { ScrollbarComponent } from '@ethlete/components';
import { applyHostListener } from '@ethlete/core';

/** The scrollbar of a page that lives in the canvas document: the SDK's bar mirrors an unseen stand-in with the page's heights. */
@Component({
  selector: 'et-canvas-scrollbar',
  template: `
    <div class="invisible absolute size-0 overflow-hidden">
      <div #standIn [style.height.px]="frameHeight()" (scroll)="report()" class="w-px overflow-y-scroll">
        <div [style.height.px]="contentHeight()"></div>
      </div>
    </div>
    <et-scrollbar [for]="standInElement()" />
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ScrollbarComponent],
  host: { class: 'absolute isolate w-3 cursor-default', '(pointerdown)': '$event.stopPropagation()' },
})
export class CanvasScrollbarComponent {
  public frameHeight = input.required<number>();
  public contentHeight = input.required<number>();
  public offset = input.required<number>();
  public offsetChange = output<number>();
  private standIn = viewChild.required<ElementRef<HTMLElement>>('standIn');
  protected standInElement = computed(() => this.standIn().nativeElement);
  private known = 0;

  constructor() {
    // The SDK's bar scrolls by the wheel unless the event is already prevented; it still bubbles to the canvas, which zooms.
    applyHostListener('wheel', (event) => event.preventDefault(), { capture: true, passive: false });

    afterRenderEffect(() => {
      const offset = this.offset();
      this.frameHeight();
      this.contentHeight();
      // Writing back an offset the bar reported itself would stop its smooth scroll.
      if (offset === this.known) return;
      const element = this.standInElement();
      element.scrollTop = offset;
      this.known = element.scrollTop;
    });
  }

  protected report() {
    const top = this.standInElement().scrollTop;
    if (Math.abs(top - this.known) < 1) return;

    this.known = top;
    this.offsetChange.emit(top);
  }
}

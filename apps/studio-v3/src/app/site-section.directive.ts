import { Directive, ElementRef, inject, input } from '@angular/core';

@Directive({ selector: '[etSiteSection]' })
export class SiteSectionDirective {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  public name = input.required<string>({ alias: 'etSiteSection' });

  public contains(point: { x: number; y: number }) {
    const box = this.host.nativeElement.getBoundingClientRect();

    return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
  }
}

/** The innermost marked section under a viewport point, e.g. "Überschrift". */
export const sectionNameAt = (sections: readonly SiteSectionDirective[], point: { x: number; y: number }) =>
  sections
    .filter((section) => section.contains(point))
    .at(-1)
    ?.name() ?? null;

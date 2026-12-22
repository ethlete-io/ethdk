import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../test-helpers';
import { CarouselComponent } from './carousel.component';
import { CAROUSEL_IMPORTS } from './carousel.imports';
import { CarouselDirective } from './headless';

@Component({
  selector: 'et-test-conditional-slides',
  template: `
    <et-carousel [loop]="false">
      @if (rows().length) {
        <ng-template [etCarouselSlide]="rows()" let-row>{{ row }}</ng-template>
      }
    </et-carousel>
  `,
  imports: [CAROUSEL_IMPORTS],
})
class ConditionalSlidesComponent {
  public carousel = viewChild.required(CarouselComponent, { read: CarouselDirective });
  public rows = signal(['one', 'two']);
}

@Component({
  selector: 'et-test-repeated-carousels',
  template: `
    @for (group of groups(); track group.id) {
      <et-carousel [loop]="false">
        @if (group.rows.length) {
          <ng-template [etCarouselSlide]="group.rows" let-row>{{ row }}</ng-template>
        }
      </et-carousel>
    }
  `,
  imports: [CAROUSEL_IMPORTS],
})
class RepeatedCarouselsComponent {
  public groups = signal([{ id: 1, rows: ['a', 'b'] }]);
}

@Component({
  selector: 'et-test-repeated-template',
  template: `
    <et-carousel [loop]="false">
      @for (group of groups(); track group.id) {
        <ng-template [etCarouselSlide]="group.rows" let-row>{{ row }}</ng-template>
      }
    </et-carousel>
  `,
  imports: [CAROUSEL_IMPORTS],
})
class RepeatedTemplateComponent {
  public carousel = viewChild.required(CarouselComponent, { read: CarouselDirective });
  public groups = signal([{ id: 1, rows: ['a', 'b'] }]);
}

const slideTexts = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('.et-carousel-item'), (item) => item.textContent?.trim());

describe('CarouselSlideDirective inside control flow', () => {
  it('renders a template inside @if and follows it when it goes away and comes back', () => {
    const fixture = TestBed.createComponent(ConditionalSlidesComponent);
    const host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    expect(slideTexts(host)).toEqual(['one', 'two']);

    fixture.componentInstance.rows.set([]);
    fixture.detectChanges();

    expect(slideTexts(host)).toEqual([]);
    expect(fixture.componentInstance.carousel().slideTemplate()).toBeNull();

    fixture.componentInstance.rows.set(['three']);
    fixture.detectChanges();

    expect(slideTexts(host)).toEqual(['three']);
  });

  it('renders a template inside @if in a carousel inside @for, also for a carousel added later', () => {
    const fixture = TestBed.createComponent(RepeatedCarouselsComponent);
    const host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    fixture.componentInstance.groups.update((groups) => [...groups, { id: 2, rows: ['c'] }]);
    fixture.detectChanges();

    expect(slideTexts(host)).toEqual(['a', 'b', 'c']);
  });

  it('renders a template inside @for and unregisters it with its row', () => {
    const fixture = TestBed.createComponent(RepeatedTemplateComponent);
    const host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    expect(slideTexts(host)).toEqual(['a', 'b']);

    fixture.componentInstance.groups.set([]);
    fixture.detectChanges();

    expect(slideTexts(host)).toEqual([]);
    expect(fixture.componentInstance.carousel().slideTemplate()).toBeNull();

    fixture.componentInstance.groups.set([{ id: 2, rows: ['c'] }]);
    fixture.detectChanges();

    expect(slideTexts(host)).toEqual(['c']);
  });
});

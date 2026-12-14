import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  numberAttribute,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { CAROUSEL_IMPORTS, CarouselComponent } from '@ethlete/components';

type Interaction = 'hover' | 'active' | 'focus-visible';

const TITLES = ['Kick-off', 'First half', 'Half time', 'Second half', 'Full time'];
const LONG_CAPTION =
  'A long caption that wraps over several lines inside the slide, the way a match report teaser runs on past a single line of text.';

@Component({
  selector: 'et-live-carousel',
  template: `
    <div class="carousel-frame">
      <et-carousel
        [style.--et-carousel-slide-gap.px]="slideGap()"
        [activeIndex]="active()"
        [itemSize]="itemSize()"
        [loop]="loop()"
        [slideAlign]="slideAlign()"
        [showControls]="showControls()"
        [showDots]="showDots()"
        [autoplay]="autoplay()"
        [autoplayTime]="autoplayTime()"
        [playOnInit]="playing()"
      >
        <ng-template [etCarouselSlide]="slides()" let-slide let-index="index">
          <div class="carousel-slide">
            <p class="carousel-slide-title">{{ index + 1 }}. {{ slide.title }}</p>
            <p>{{ slide.body }}</p>
            <p class="carousel-slide-meta">slide {{ index + 1 }} of {{ count() }}</p>
          </div>
        </ng-template>
      </et-carousel>
    </div>
  `,
  styles: `
    .carousel-frame {
      padding: 2.4rem;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font-size: 1.4rem;

      .carousel-slide {
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        gap: 0.4rem;
        box-sizing: border-box;
        block-size: 100%;
        min-block-size: 200px;
        padding: 2.4rem;
        border-radius: 12px;
        background: color-mix(in srgb, var(--et-surface-text) 14%, transparent);
        color: var(--et-surface-text);
      }

      .carousel-slide p {
        margin: 0;
      }

      .carousel-slide-title {
        font-size: 2rem;
        font-weight: 600;
      }

      .carousel-slide-meta {
        font-size: 1.2rem;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [CAROUSEL_IMPORTS],
})
export default class LiveCarousel {
  public count = input(5, { transform: numberAttribute });
  public longCaption = input(false, { transform: booleanAttribute });
  public active = input(0, { transform: numberAttribute });
  public itemSize = input<'full' | 'half' | 'third'>('full');
  public loop = input(true, { transform: booleanAttribute });
  public slideAlign = input<'start' | 'center'>('start');
  public slideGap = input(0, { transform: numberAttribute });
  public showControls = input(true, { transform: booleanAttribute });
  public showDots = input(true, { transform: booleanAttribute });
  public autoplay = input(false, { transform: booleanAttribute });
  public playing = input(true, { transform: booleanAttribute });
  public autoplayTime = input(5000, { transform: numberAttribute });
  public previous = input<Interaction | null>(null);
  public next = input<Interaction | null>(null);
  public playToggle = input<Interaction | null>(null);
  public dot = input<{ index: number; interaction?: Interaction } | null>(null);

  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private carousel = viewChild.required(CarouselComponent);

  protected slides = computed(() =>
    Array.from({ length: this.count() }, (_, index) => ({
      title: TITLES[index % TITLES.length],
      body: this.longCaption() && index === 0 ? LONG_CAPTION : 'A short line about the slide.',
    })),
  );

  constructor() {
    afterRenderEffect(() => {
      if (!this.carousel().carousel.hasMultipleSlides()) return;

      const dot = this.dot();
      const forced: [string, Interaction | null | undefined][] = [
        ['[etCarouselPrevious]', this.previous()],
        ['[etCarouselNext]', this.next()],
        ['.et-carousel-play-toggle', this.playToggle()],
        [`.et-carousel-dot:nth-child(${(dot?.index ?? 0) + 1})`, dot?.interaction],
      ];
      for (const [selector, interaction] of forced)
        if (interaction) this.host.querySelector(selector)?.setAttribute('data-et-force', interaction);
    });
  }
}

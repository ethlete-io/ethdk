import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, ElementRef, input, viewChildren, ViewEncapsulation } from '@angular/core';
import {
  BUTTON_IMPORTS,
  ButtonSize,
  ButtonVariant,
  CARD_IMPORTS,
  CardVariant,
  FORM_FIELD_IMPORTS,
  INPUT_IMPORTS,
} from '@ethlete/components';
import { maskOf, sectionNameAt, SiteSectionDirective } from './direction-site.component';
import { fontStackOf, headingFontOf, siteStyleOf } from './direction-theme';
import { sectionLabelOf } from './explorer-tree';
import { innermostPartOf, isFilledText, rectHolds } from './figma-layout';
import { FreeHeading, FreeNode, freeTreeOf, scopedCssOf } from './free-section';
import { FreeSectionComponent } from './free-section.component';
import { PartHostDirective } from './part-host.directive';
import {
  CatalogSection,
  Direction,
  PageSection,
  PageSectionType,
  Pairing,
  PaletteColors,
  PartRecord,
  SiteIcons,
  SpacingScale,
  StartPage,
} from './studio-bridge';

type Item = {
  icon: Record<string, string> | null;
  title: string;
  text: string;
  price: string;
  quote: string;
  name: string;
  question: string;
  answer: string;
};

type CatalogView = {
  kind: 'catalog';
  id: string;
  type: PageSectionType;
  layout: string;
  name: string;
  eyebrow: string;
  title: string;
  headline: string;
  text: string;
  button: string;
  secondary: string;
  placeholder: string;
  nav: string[];
  links: string[];
  items: Item[];
  css: Record<string, string>;
};

type FreeView = { kind: 'free'; id: string; name: string; nodes: readonly FreeNode[]; css: string; scope: string };

type SectionView = CatalogView | FreeView;

const LAYOUT_CSS: Record<string, Record<string, string>> = {
  'header:left': { root: '@3xl:flex-row @3xl:items-center', nav: '@3xl:ml-auto' },
  'header:center': { root: 'items-center', nav: 'justify-center' },
  'hero:split': { root: '@3xl:grid-cols-2', copy: 'items-start', text: 'text-et-surface-text-muted' },
  'hero:center': { copy: 'mx-auto items-center text-center', text: 'text-et-surface-text-muted' },
  'hero:full': {
    root: 'bg-(--et-tone-fill-rest) text-(--et-tone-on-fill-rest)',
    copy: 'mx-auto items-center text-center',
  },
  'benefits:cards': { list: '@3xl:grid-cols-3' },
  'benefits:list': { list: '@3xl:grid-cols-2', item: 'border-b pb-(--space-4)' },
  'products:grid': { list: 'grid @3xl:grid-cols-3' },
  'products:row': { list: 'flex overflow-hidden', item: 'w-[70%] @3xl:w-[30%]' },
  'faq:columns': { list: '@3xl:grid-cols-2' },
  'newsletter:inline': { box: 'rounded-(--et-radius-lg) p-(--space-5) @3xl:flex-row @3xl:items-end' },
  'newsletter:card': { box: 'mx-auto max-w-3xl items-center text-center' },
  'footer:simple': { root: '@3xl:flex-row @3xl:items-center', links: '@3xl:ml-auto' },
  'footer:cols': { root: '@3xl:grid @3xl:grid-cols-[2fr_3fr]', links: '@3xl:grid @3xl:grid-cols-2' },
};

const FOUR_COLUMNS: Record<string, string> = {
  'benefits:cards': '@3xl:grid-cols-4',
  'products:grid': 'grid @3xl:grid-cols-4',
};

const cssOf = (section: CatalogSection, count: number) => {
  const key = [section.type, section.layout].join(':');
  const css = LAYOUT_CSS[key] ?? {};
  const four = count === 4 ? FOUR_COLUMNS[key] : undefined;

  return four ? { ...css, list: four } : css;
};

type ButtonDefaults = { id: string; variant: ButtonVariant; size: ButtonSize };

const HERO_BUTTON: ButtonDefaults = { id: 'primary-button', variant: 'filled', size: 'md' };

const BUTTON_DEFAULTS: Record<string, ButtonDefaults> = {
  'header.button': { id: 'header-button', variant: 'filled', size: 'sm' },
  'hero.button': HERO_BUTTON,
  'hero.secondary': { id: 'secondary-button', variant: 'outline', size: 'md' },
  'newsletter.button': HERO_BUTTON,
};

const textOf = (value: unknown) => (typeof value === 'string' ? value : '');

const textsOf = (value: unknown) => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []);

const recordOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const freeViewOf = ({
  name,
  section,
  scope,
  heading,
}: {
  name: string;
  section: Exclude<PageSection, CatalogSection>;
  scope: string;
  heading: FreeHeading;
}): FreeView => {
  try {
    return {
      kind: 'free',
      id: section.id,
      name,
      nodes: freeTreeOf(section.html),
      css: scopedCssOf(section.css, { scope: '[data-studio-section=' + JSON.stringify(scope) + ']', heading }),
      scope,
    };
  } catch {
    return { kind: 'free', id: section.id, name, nodes: [], css: '', scope };
  }
};

const sectionViewOf = ({
  page,
  section,
  icons,
  instance,
  heading,
}: {
  page: StartPage;
  section: PageSection;
  icons: SiteIcons | null;
  instance: string;
  heading: FreeHeading;
}): SectionView => {
  if (!('type' in section)) {
    return freeViewOf({
      name: sectionLabelOf(page, section),
      section,
      scope: [instance, section.id].join('-'),
      heading,
    });
  }
  const content = section.content;
  const items = (Array.isArray(content['items']) ? content['items'] : []).map(recordOf).map((item) => ({
    icon: maskOf(icons?.svgs[textOf(item['icon'])]),
    title: textOf(item['title']),
    text: textOf(item['text']),
    price: textOf(item['price']),
    quote: textOf(item['quote']),
    name: textOf(item['name']),
    question: textOf(item['question']),
    answer: textOf(item['answer']),
  }));

  return {
    kind: 'catalog',
    id: section.id,
    type: section.type,
    layout: section.layout,
    name: sectionLabelOf(page, section),
    eyebrow: textOf(content['eyebrow']),
    title: textOf(content['title']),
    headline: textOf(content['headline']),
    text: textOf(content['text']),
    button: textOf(content['button']),
    secondary: textOf(content['secondary']),
    placeholder: textOf(content['placeholder']),
    nav: textsOf(content['nav']),
    links: textsOf(content['links']),
    items,
    css: cssOf(section, items.length),
  };
};

let siteInstances = 0;

@Component({
  selector: 'et-page-site',
  template: `
    <div
      [style]="themeStyle()"
      class="et-color--inherited et-surface--direction @container flex flex-1 flex-col bg-et-surface-background text-et-surface-text"
    >
      @for (section of sections(); track section.id) {
        <div
          #sectionBox
          [class.outline-4]="section.id === marked()"
          [attr.data-section-id]="section.id"
          class="flex flex-col -outline-offset-4 outline-et-tone-brand-fill"
        >
          @if (section.kind === 'free') {
            <et-free-section
              [etSiteSection]="section.name"
              [nodes]="section.nodes"
              [sectionScope]="section.scope"
              [css]="section.css"
              [parts]="parts()"
              [icons]="icons()"
              [logoUrl]="logoUrl()"
              [brand]="direction().sample.brand"
              [headingFont]="headingFont()"
              [headingWeight]="headingWeight()"
            />
          } @else {
            @switch (section.type) {
              @case ('header') {
                <header
                  [class]="section.css['root']"
                  [etSiteSection]="section.name"
                  class="flex flex-col gap-(--space-3) border-b border-et-surface-border px-(--space-5) py-(--space-4) @3xl:px-(--space-7)"
                >
                  <ng-container
                    *ngTemplateOutlet="
                      brandTpl;
                      context: {
                        $implicit: section.layout === 'center' ? 'h-[3.2rem] self-center' : 'h-[3.2rem] self-start',
                      }
                    "
                  />
                  <nav
                    [class]="section.css['nav']"
                    class="flex flex-wrap items-center gap-x-(--space-5) gap-y-(--space-1) text-sm text-et-surface-text-muted"
                  >
                    @for (item of section.nav; track $index) {
                      <span>{{ item }}</span>
                    }
                    @if (IS_FILLED_TEXT(section.button)) {
                      <button
                        [attr.data-part-id]="button('header.button').id"
                        [variant]="button('header.button').variant"
                        [size]="button('header.button').size"
                        class="pointer-events-none"
                        etPart
                        et-button
                        type="button"
                        tabindex="-1"
                      >
                        {{ section.button }}
                      </button>
                    }
                  </nav>
                </header>
              }
              @case ('hero') {
                <section
                  [class]="section.css['root']"
                  [etSiteSection]="section.name"
                  class="grid items-center gap-(--space-6) px-(--space-5) py-(--space-7) @3xl:px-(--space-7) @3xl:py-(--space-8)"
                >
                  <div [class]="section.css['copy']" class="flex max-w-3xl flex-col gap-(--space-3)">
                    @if (section.eyebrow) {
                      <span class="text-sm font-semibold tracking-wide uppercase opacity-80">{{
                        section.eyebrow
                      }}</span>
                    }
                    <h1
                      [style.font-family]="headingFont()"
                      [style.font-weight]="headingWeight()"
                      class="m-0 text-[3.2rem] leading-[1.1] font-bold @3xl:text-[4.8rem]"
                    >
                      {{ section.headline }}
                    </h1>
                    <p [class]="section.css['text']" class="m-0 text-base @3xl:text-lg">
                      {{ section.text }}
                    </p>
                    <div class="mt-(--space-2) flex flex-wrap gap-(--space-2)">
                      @if (IS_FILLED_TEXT(section.button)) {
                        <button
                          [attr.data-part-id]="button('hero.button').id"
                          [variant]="button('hero.button').variant"
                          [size]="button('hero.button').size"
                          class="pointer-events-none"
                          etPart
                          et-button
                          type="button"
                          tabindex="-1"
                        >
                          {{ section.button }}
                          @if (arrow(); as icon) {
                            <span [style]="icon" class="size-[1.2em] shrink-0 bg-current"></span>
                          }
                        </button>
                      }
                      @if (IS_FILLED_TEXT(section.secondary)) {
                        <button
                          [attr.data-part-id]="button('hero.secondary').id"
                          [variant]="button('hero.secondary').variant"
                          [size]="button('hero.secondary').size"
                          class="pointer-events-none"
                          etPart
                          et-button
                          type="button"
                          tabindex="-1"
                        >
                          {{ section.secondary }}
                        </button>
                      }
                    </div>
                  </div>
                  @if (section.layout === 'split') {
                    <div
                      class="flex aspect-4/3 items-center justify-center rounded-(--et-radius-lg) bg-et-surface-next-background p-(--space-6)"
                    >
                      <ng-container *ngTemplateOutlet="brandTpl; context: { $implicit: 'h-[8rem] max-w-full' }" />
                    </div>
                  }
                </section>
              }
              @case ('benefits') {
                <section
                  [etSiteSection]="section.name"
                  class="flex flex-col gap-(--space-5) px-(--space-5) py-(--space-7) @3xl:px-(--space-7)"
                >
                  <ng-container *ngTemplateOutlet="titleTpl; context: { $implicit: section.title }" />
                  <div [class]="section.css['list']" class="grid gap-(--space-4)">
                    @for (item of section.items; track $index) {
                      @if (section.layout === 'cards') {
                        <et-card
                          [attr.data-part-id]="card('tile').id"
                          [variant]="card('tile').variant"
                          class="flex-col border-et-surface-border"
                          etPart
                        >
                          <ng-container *ngTemplateOutlet="benefitTpl; context: { $implicit: item }" />
                        </et-card>
                      } @else {
                        <div [class]="section.css['item']" class="flex gap-(--space-3) border-et-surface-border">
                          <ng-container *ngTemplateOutlet="benefitTpl; context: { $implicit: item }" />
                        </div>
                      }
                    }
                  </div>
                </section>
              }
              @case ('products') {
                <section
                  [etSiteSection]="section.name"
                  class="flex flex-col gap-(--space-5) px-(--space-5) py-(--space-7) @3xl:px-(--space-7)"
                >
                  <ng-container *ngTemplateOutlet="titleTpl; context: { $implicit: section.title }" />
                  <div [class]="section.css['list']" class="gap-(--space-4)">
                    @for (item of section.items; track $index) {
                      <et-card
                        [attr.data-part-id]="card('tile').id"
                        [variant]="card('tile').variant"
                        [class]="section.css['item']"
                        class="shrink-0"
                        etPart
                      >
                        <div class="aspect-square rounded-(--et-radius-lg) bg-et-surface-next-background"></div>
                        <span
                          [style.font-family]="headingFont()"
                          [style.font-weight]="headingWeight()"
                          class="text-lg font-semibold"
                          >{{ item.title }}</span
                        >
                        <span class="text-sm text-et-surface-text-muted">{{ item.text }}</span>
                        @if (item.price) {
                          <span class="font-semibold text-et-tone-text">{{ item.price }}</span>
                        }
                      </et-card>
                    }
                  </div>
                </section>
              }
              @case ('reviews') {
                <section
                  [etSiteSection]="section.name"
                  class="flex flex-col gap-(--space-5) px-(--space-5) py-(--space-7) @3xl:px-(--space-7)"
                >
                  <ng-container *ngTemplateOutlet="titleTpl; context: { $implicit: section.title }" />
                  @if (section.layout === 'quote') {
                    @if (section.items[0]; as item) {
                      <figure class="m-0 mx-auto flex max-w-3xl flex-col items-center gap-(--space-3) text-center">
                        <blockquote [style.font-family]="headingFont()" class="m-0 text-xl @3xl:text-2xl">
                          „{{ item.quote }}“
                        </blockquote>
                        <figcaption class="text-sm text-et-surface-text-muted">{{ item.name }}</figcaption>
                      </figure>
                    }
                  } @else {
                    <div class="grid gap-(--space-4) @3xl:grid-cols-3">
                      @for (item of section.items; track $index) {
                        <et-card [attr.data-part-id]="card('tile').id" [variant]="card('tile').variant" etPart>
                          <blockquote class="m-0">„{{ item.quote }}“</blockquote>
                          <span class="text-sm text-et-surface-text-muted">{{ item.name }}</span>
                        </et-card>
                      }
                    </div>
                  }
                </section>
              }
              @case ('faq') {
                <section
                  [etSiteSection]="section.name"
                  class="flex flex-col gap-(--space-5) px-(--space-5) py-(--space-7) @3xl:px-(--space-7)"
                >
                  <ng-container *ngTemplateOutlet="titleTpl; context: { $implicit: section.title }" />
                  <div [class]="section.css['list']" class="grid gap-x-(--space-6) gap-y-(--space-4)">
                    @for (item of section.items; track $index) {
                      <div class="flex flex-col gap-(--space-1) border-b border-et-surface-border pb-(--space-3)">
                        <span class="font-semibold">{{ item.question }}</span>
                        <span class="text-sm text-et-surface-text-muted">{{ item.answer }}</span>
                      </div>
                    }
                  </div>
                </section>
              }
              @case ('newsletter') {
                <section [etSiteSection]="section.name" class="px-(--space-5) py-(--space-7) @3xl:px-(--space-7)">
                  @if (section.layout === 'card') {
                    <et-card
                      [attr.data-part-id]="card('box').id"
                      [variant]="card('box').variant"
                      [class]="section.css['box']"
                      etPart
                    >
                      <ng-container *ngTemplateOutlet="newsletterTpl; context: { $implicit: section }" />
                    </et-card>
                  } @else {
                    <div
                      [class]="section.css['box']"
                      class="flex flex-col gap-(--space-4) bg-et-surface-next-background"
                    >
                      <ng-container *ngTemplateOutlet="newsletterTpl; context: { $implicit: section }" />
                    </div>
                  }
                </section>
              }
              @case ('footer') {
                <footer
                  [class]="section.css['root']"
                  [etSiteSection]="section.name"
                  class="mt-auto flex flex-col gap-(--space-4) border-t border-et-surface-border px-(--space-5) py-(--space-6) text-sm text-et-surface-text-muted @3xl:px-(--space-7)"
                >
                  <div class="flex flex-col gap-(--space-2)">
                    @if (section.layout === 'cols') {
                      <ng-container *ngTemplateOutlet="brandTpl; context: { $implicit: 'h-[2.4rem] self-start' }" />
                    }
                    <span>{{ section.text }}</span>
                  </div>
                  <div [class]="section.css['links']" class="flex flex-wrap gap-x-(--space-5) gap-y-(--space-2)">
                    @for (link of section.links; track $index) {
                      <span>{{ link }}</span>
                    }
                  </div>
                </footer>
              }
            }
          }
        </div>
      }
    </div>

    <ng-template #benefitTpl let-item>
      @if (item.icon; as icon) {
        <span [style]="icon" class="size-[2.4rem] shrink-0 bg-current text-et-tone-text"></span>
      }
      <div class="flex flex-col gap-(--space-1)">
        <span [style.font-family]="headingFont()" [style.font-weight]="headingWeight()" class="text-lg font-semibold">{{
          item.title
        }}</span>
        <span class="text-sm text-et-surface-text-muted">{{ item.text }}</span>
      </div>
    </ng-template>

    <ng-template #newsletterTpl let-section>
      <div class="flex flex-1 flex-col gap-(--space-1)">
        <ng-container *ngTemplateOutlet="titleTpl; context: { $implicit: section.title }" />
        <span class="text-sm text-et-surface-text-muted">{{ section.text }}</span>
      </div>
      <div class="pointer-events-none flex w-full flex-col gap-(--space-2) @3xl:w-auto @3xl:flex-row">
        <et-form-field class="@3xl:w-[28rem]">
          <et-input [placeholder]="section.placeholder" [aria-label]="section.placeholder || section.button" />
        </et-form-field>
        @if (IS_FILLED_TEXT(section.button)) {
          <button
            [attr.data-part-id]="button('newsletter.button').id"
            [variant]="button('newsletter.button').variant"
            [size]="button('newsletter.button').size"
            etPart
            et-button
            type="button"
            tabindex="-1"
          >
            {{ section.button }}
          </button>
        }
      </div>
    </ng-template>

    <ng-template #brandTpl let-size>
      @if (logoUrl(); as url) {
        <img [src]="url" [alt]="direction().sample.brand" [class]="size + ' w-auto'" />
      } @else {
        <span
          [style.font-family]="headingFont()"
          [style.font-weight]="headingWeight()"
          class="text-xl font-bold text-et-tone-text"
          >{{ direction().sample.brand }}</span
        >
      }
    </ng-template>

    <ng-template #titleTpl let-title>
      @if (title) {
        <h2
          [style.font-family]="headingFont()"
          [style.font-weight]="headingWeight()"
          class="m-0 text-2xl font-bold @3xl:text-[3.6rem] @3xl:leading-[1.15]"
        >
          {{ title }}
        </h2>
      }
    </ng-template>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    CARD_IMPORTS,
    FORM_FIELD_IMPORTS,
    FreeSectionComponent,
    INPUT_IMPORTS,
    NgTemplateOutlet,
    PartHostDirective,
    SiteSectionDirective,
  ],
  host: { class: 'flex flex-col' },
})
export class PageSiteComponent {
  public page = input.required<StartPage>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  public icons = input<SiteIcons | null>(null);
  public logo = input<string | null>(null);
  public marked = input<string | null>(null);
  public parts = input<readonly PartRecord[]>([]);
  private siteSections = viewChildren(SiteSectionDirective);
  private partHosts = viewChildren(PartHostDirective);
  private freeSections = viewChildren(FreeSectionComponent);
  private sectionBoxes = viewChildren('sectionBox', { read: ElementRef<HTMLElement> });
  private readonly SITE_INSTANCE = 'site-' + ++siteInstances;

  protected themeStyle = computed(() =>
    siteStyleOf(this.direction(), {
      palette: this.palette(),
      typography: this.typography(),
      spacing: this.spacing(),
    }),
  );
  protected logoUrl = computed(() => {
    const svg = this.logo();

    return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
  });
  private partBySlot = computed(
    () => new Map(this.parts().flatMap((part) => part.usedBy.map((use) => [use.slot, part] as const))),
  );
  protected arrow = computed(() => maskOf(this.icons()?.svgs['arrow-right']));
  protected headingFont = computed(() => {
    const heading = this.typography()?.heading;

    return heading ? fontStackOf(heading) : headingFontOf(this.direction());
  });
  protected headingWeight = computed(() => this.typography()?.heading.weight ?? null);
  protected sections = computed(() =>
    this.page().sections.map((section) =>
      sectionViewOf({
        page: this.page(),
        section,
        icons: this.icons(),
        instance: this.SITE_INSTANCE,
        heading: { font: this.headingFont(), weight: this.headingWeight() },
      }),
    ),
  );

  protected readonly IS_FILLED_TEXT = isFilledText;

  protected button(slot: string) {
    const fallback = BUTTON_DEFAULTS[slot] ?? HERO_BUTTON;
    const part = this.partBySlot().get(slot);

    return {
      id: part?.id ?? fallback.id,
      variant: (part?.appearance['variant'] ?? fallback.variant) as ButtonVariant,
      size: (part?.appearance['size'] ?? fallback.size) as ButtonSize,
    };
  }

  protected card(slot: string) {
    const part = this.partBySlot().get(slot);

    return { id: part?.id ?? 'card', variant: (part?.appearance['variant'] ?? 'outlined') as CardVariant };
  }

  /** The part under a viewport point, the innermost one: a button in a card beats the card. */
  public partIdAt(point: { x: number; y: number }) {
    const hits = [...this.partHosts(), ...this.freeSections().flatMap((section) => section.partHosts())].map(
      (part) => ({ partId: part.partId(), rect: part.rect() }),
    );

    return innermostPartOf(hits, point);
  }

  /** The page section under a viewport point, e.g. "Bühne". */
  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.siteSections(), point);
  }

  public sectionRectOf(id: string) {
    return this.sectionBoxes()
      .filter((ref) => ref.nativeElement.dataset['sectionId'] === id)
      .map((ref) => ref.nativeElement.getBoundingClientRect());
  }

  public sectionElements() {
    return this.sectionBoxes().map((ref) => ref.nativeElement);
  }

  public sectionTopsOf() {
    return Object.fromEntries(
      this.sectionBoxes().map((ref): [string, number] => [
        ref.nativeElement.dataset['sectionId'] ?? '',
        ref.nativeElement.getBoundingClientRect().top,
      ]),
    );
  }

  public sectionIdAt(point: { x: number; y: number }) {
    const box = this.sectionBoxes()
      .map((ref) => ref.nativeElement)
      .find((element) => {
        const rect = element.getBoundingClientRect();

        return rectHolds(rect, point);
      });

    return box?.dataset['sectionId'] ?? null;
  }
}

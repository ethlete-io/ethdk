import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  computed,
  CSP_NONCE,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { maskOf } from './direction-site.component';
import {
  aspectRatioOf,
  FreeNode,
  partStyleOf,
  placeholderStyleOf,
  withDataRowsOf,
  withPartIconsOf,
} from './free-section';
import { PartHostDirective } from './part-host.directive';
import { placeholderSrcOf } from './picture-placeholder';
import { SDK_PART_IMPORTS } from './sdk-part-imports';
import { FALLBACK_SDK_PART, SDK_PARTS, SdkPartKind, sdkPartRowOf } from './sdk-parts';
import { PartRecord, ProductDataSet, SiteIcons } from './studio-bridge';

type SdkPartInputsOf<TKind extends SdkPartKind> = {
  [TInput in keyof (typeof SDK_PARTS)[TKind]['inputs']]: (typeof SDK_PARTS)[TKind]['inputs'][TInput] extends {
    values: readonly (infer TValue)[];
  }
    ? TValue
    : never;
};

export type FreePart = {
  [TKind in SdkPartKind]: { id: string; kind: TKind; inputs: SdkPartInputsOf<TKind>; style: Record<string, string> };
}[SdkPartKind];

type FreeImageNode = Extract<FreeNode, { kind: 'media' }>;

/** The image an `image`-shaped part shows: the first image `studio-media` among its children. */
const imageOf = (children: readonly FreeNode[]): FreeImageNode | null =>
  children.find((child): child is FreeImageNode => child.kind === 'media' && child.media === 'image') ?? null;

/** The slides of a `carousel` part: its children, each row of a `studio-repeat` its own slide, blank text dropped. */
export const carouselSlidesOf = (children: readonly FreeNode[]): FreeNode[] =>
  children.flatMap((child) => {
    if (child.kind === 'repeat') return carouselSlidesOf(child.children);
    if (child.kind === 'text' && !child.text.trim()) return [];

    return [child];
  });

/** The SDK host a `studio-part` ref renders as: the registry row of the part's kind with its inputs, the fallback family for a part the product does not know. */
export const freePartOf = (parts: readonly PartRecord[], ref: string): FreePart => {
  const part = parts.find((candidate) => candidate.id === ref);
  const kind = part && sdkPartRowOf(part.kind) ? (part.kind as SdkPartKind) : FALLBACK_SDK_PART;
  const appearance = part?.appearance ?? {};
  const inputs = Object.fromEntries(
    Object.entries(SDK_PARTS[kind].inputs).map(([name, input]) => {
      const value = appearance[name];

      return [
        name,
        value !== undefined && (input.values as readonly string[]).includes(value) ? value : input.fallback,
      ];
    }),
  );

  return { id: ref, kind, inputs, style: partStyleOf(appearance) } as FreePart;
};

@Component({
  selector: 'et-free-section',
  template: `
    <ng-template #nodesTpl let-nodes>
      @for (node of nodes; track $index) {
        @switch (node.kind) {
          @case ('text') {
            <ng-container>{{ node.text }}</ng-container>
          }
          @case ('part') {
            @if (part(node.ref); as part) {
              <!-- sdk-part-hosts -->
              @switch (part.kind) {
                @case ('button') {
                  <button
                    [attr.data-part-id]="part.id"
                    [variant]="part.inputs.variant"
                    [size]="part.inputs.size"
                    [style]="part.style"
                    [disabled]="disabled()"
                    [class]="node.className"
                    etPart
                    et-button
                    type="button"
                    tabindex="-1"
                  >
                    <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                  </button>
                }
                @case ('card') {
                  <et-card
                    [attr.data-part-id]="part.id"
                    [variant]="part.inputs.variant"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                  </et-card>
                }
                @case ('carousel') {
                  <et-carousel
                    [attr.data-part-id]="part.id"
                    [itemSize]="part.inputs.itemSize"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    <ng-template [etCarouselSlide]="node.children" let-slide>
                      <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: [slide] }" />
                    </ng-template>
                  </et-carousel>
                }
                @case ('picture') {
                  @if (IMAGE_OF(node.children); as image) {
                    <et-picture
                      [attr.data-part-id]="part.id"
                      [style]="part.style"
                      [class]="node.className"
                      [attr.data-image]="image.asset ?? null"
                      [attr.data-image-state]="image.asset && images()[image.asset] ? 'real' : 'placeholder'"
                      [attr.title]="
                        image.purpose ? image.label + ' · ' + image.purpose + ' ' + image.aspect : image.label
                      "
                      [defaultSrc]="
                        (image.asset && images()[image.asset]) ||
                        PLACEHOLDER_SRC_OF({ id: image.asset ?? image.label, label: image.label, aspect: image.aspect })
                      "
                      [alt]="image.label"
                      [aspectRatio]="ASPECT_RATIO_OF(image.aspect)"
                      etPart
                      fit="cover"
                    />
                  }
                }
              }
              <!-- /sdk-part-hosts -->
            }
          }
          @case ('logo') {
            <studio-logo [class]="node.className" class="inline-flex h-10 items-center">
              @if (logoUrl(); as url) {
                <img [src]="url" [alt]="brand()" class="h-full w-auto max-w-none" />
              } @else {
                <span
                  [style.font-family]="headingFont()"
                  [style.font-weight]="headingWeight()"
                  class="text-xl font-bold text-et-tone-text"
                  >{{ brand() }}</span
                >
              }
            </studio-logo>
          }
          @case ('icon') {
            <span
              [style]="icon(node.name)"
              [class]="node.className"
              class="inline-block size-[1.2em] shrink-0 bg-current"
            ></span>
          }
          @case ('repeat') {
            @if (dataMarked()) {
              <span
                class="absolute z-10 block w-fit -translate-y-full rounded-sm bg-et-tone-brand-fill px-1.5 py-0.5 text-xs text-et-tone-brand-on-fill"
                data-set-badge
                >Serverdaten · {{ dataNameOf(node.set) }}</span
              >
            }
            <div
              [class]="node.className"
              [class.outline-2]="dataMarked()"
              [class.outline-dashed]="dataMarked()"
              [attr.data-set]="node.set"
              [attr.data-set-rows]="node.rows ?? 0"
              class="outline-offset-4 outline-et-tone-brand-fill"
            >
              <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
            </div>
          }
          @case ('row') {
            <span [attr.data-row]="node.value" class="contents">
              <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
            </span>
          }
          @case ('media') {
            @if (node.asset && images()[node.asset]; as url) {
              <img
                [src]="url"
                [alt]="node.label"
                [style.aspect-ratio]="ASPECT_RATIO_OF(node.aspect)"
                [attr.data-image]="node.asset"
                [class]="node.className"
                class="block w-full rounded-(--et-radius-lg) object-cover"
                data-image-state="real"
              />
            } @else {
              <studio-media
                [attr.aria-label]="node.label || null"
                [attr.data-media]="node.media"
                [attr.data-image]="node.asset ?? null"
                [attr.data-image-state]="node.asset ? 'placeholder' : null"
                [style.aspect-ratio]="ASPECT_RATIO_OF(node.aspect)"
                [style]="PLACEHOLDER_STYLE_OF(node.asset ?? node.label)"
                [attr.title]="node.asset ? node.label + ' · ' + node.purpose + ' ' + node.aspect : node.label"
                [class]="node.className"
                [class.aspect-video]="node.media === 'video' && !node.aspect"
                class="relative block overflow-hidden rounded-(--et-radius-lg)"
                role="img"
              >
                <span
                  class="absolute top-1.5 left-1.5 max-w-[calc(100%-1.2rem)] truncate rounded-sm bg-black/55 px-1 py-px font-sans text-[1rem] leading-tight text-white"
                  data-placeholder-label
                  >{{ node.label }}</span
                >
              </studio-media>
            }
          }
          @case ('element') {
            @switch (node.tag) {
              @case ('div') {
                <div [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </div>
              }
              @case ('section') {
                <section [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </section>
              }
              @case ('header') {
                <header [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </header>
              }
              @case ('footer') {
                <footer [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </footer>
              }
              @case ('nav') {
                <nav [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </nav>
              }
              @case ('main') {
                <main [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </main>
              }
              @case ('article') {
                <article [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </article>
              }
              @case ('aside') {
                <aside [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </aside>
              }
              @case ('ul') {
                <ul [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </ul>
              }
              @case ('ol') {
                <ol [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </ol>
              }
              @case ('li') {
                <li [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </li>
              }
              @case ('h1') {
                <h1 [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </h1>
              }
              @case ('h2') {
                <h2 [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </h2>
              }
              @case ('h3') {
                <h3 [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </h3>
              }
              @case ('h4') {
                <h4 [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </h4>
              }
              @case ('p') {
                <p [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </p>
              }
              @case ('span') {
                <span [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </span>
              }
              @case ('strong') {
                <strong [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </strong>
              }
              @case ('em') {
                <em [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </em>
              }
              @case ('small') {
                <small [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </small>
              }
              @case ('figure') {
                <figure [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </figure>
              }
              @case ('figcaption') {
                <figcaption [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </figcaption>
              }
              @case ('blockquote') {
                <blockquote [class]="node.className" [attr.aria-label]="node.label || null">
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </blockquote>
              }
              @case ('time') {
                <time
                  [class]="node.className"
                  [attr.aria-label]="node.label || null"
                  [attr.datetime]="node.datetime ?? null"
                >
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </time>
              }
              @case ('a') {
                <a
                  [class]="node.className"
                  [attr.aria-label]="node.label || null"
                  [attr.href]="node.href ?? null"
                  (click)="$event.preventDefault()"
                  tabindex="-1"
                >
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </a>
              }
              @case ('br') {
                <br [class]="node.className" />
              }
              @case ('hr') {
                <hr [class]="node.className" />
              }
            }
          }
        }
      }
    </ng-template>
    <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: shownNodes() }" />
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SDK_PART_IMPORTS, NgTemplateOutlet, PartHostDirective],
  host: { class: 'block @container', '[attr.data-studio-section]': 'sectionScope()' },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class FreeSectionComponent {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  public nodes = input.required<readonly FreeNode[]>();
  public sectionScope = input.required<string>();
  public css = input.required<string>();
  public parts = input<readonly PartRecord[]>([]);
  public icons = input<SiteIcons | null>(null);
  public logoUrl = input<string | null>(null);
  public images = input<Readonly<Record<string, string>>>({});
  public dataSets = input<readonly ProductDataSet[]>([]);
  public dataMarked = input(false);
  public brand = input('');
  public headingFont = input<string | null>(null);
  public headingWeight = input<number | null>(null);
  public disabled = input(false);

  public partHosts = viewChildren(PartHostDirective);

  protected readonly ASPECT_RATIO_OF = aspectRatioOf;
  protected readonly PLACEHOLDER_STYLE_OF = placeholderStyleOf;
  protected readonly PLACEHOLDER_SRC_OF = placeholderSrcOf;
  protected readonly IMAGE_OF = imageOf;
  protected shownNodes = computed(() => {
    const parts = this.parts();

    const rows = Object.fromEntries(this.dataSets().map((set) => [set.id, set.rows]));

    const withSlides = (node: FreeNode): FreeNode => {
      if (!('children' in node)) return node;
      const children = node.children.map(withSlides);
      const kind = node.kind === 'part' ? parts.find((part) => part.id === node.ref)?.kind : undefined;
      const slides = kind !== undefined && sdkPartRowOf(kind)?.shape === 'template';

      return { ...node, children: slides ? carouselSlidesOf(children) : children };
    };

    return withDataRowsOf(
      withPartIconsOf(this.nodes(), (ref) => parts.find((part) => part.id === ref)?.appearance['icon']),
      rows,
    ).map(withSlides);
  });
  private partsById = computed(() => {
    const parts = this.parts();

    return (ref: string) => freePartOf(parts, ref);
  });

  public constructor() {
    const renderer = injectRenderer();
    const nonce = inject(CSP_NONCE, { optional: true });
    const style = renderer.createElement('style');
    if (nonce) renderer.setAttribute(style, 'nonce', nonce);
    renderer.insertBefore(this.host.nativeElement, style, this.host.nativeElement.firstChild);
    effect(() => renderer.setTextContent(style, this.css()));
    inject(DestroyRef).onDestroy(() => renderer.removeChild(this.host.nativeElement, style));
  }

  protected part(ref: string) {
    return this.partsById()(ref);
  }

  protected dataNameOf(id: string) {
    return this.dataSets().find((set) => set.id === id)?.name ?? id;
  }

  protected icon(name: string) {
    return maskOf(this.icons()?.svgs[name]);
  }
}

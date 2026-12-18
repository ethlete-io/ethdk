import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  Component,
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
import { BUTTON_IMPORTS, ButtonSize, ButtonVariant, CARD_IMPORTS, CardVariant } from '@ethlete/components';
import { injectRenderer } from '@ethlete/core';
import { maskOf } from './direction-site.component';
import { aspectRatioOf, FreeNode, partStyleOf, withDataRowsOf, withPartIconsOf } from './free-section';
import { PartHostDirective } from './part-host.directive';
import { PartRecord, ProductDataSet, SiteIcons } from './studio-bridge';

export type FreePart =
  | { id: string; kind: 'card'; variant: CardVariant; style: Record<string, string> }
  | { id: string; kind: 'button'; variant: ButtonVariant; size: ButtonSize; style: Record<string, string> };

const FALLBACK_BUTTON = { variant: 'filled' as ButtonVariant, size: 'md' as ButtonSize };

/** The SDK host a `studio-part` ref renders as: the part's kind and look, a filled button for a part the product does not know. */
export const freePartOf = (parts: readonly PartRecord[], ref: string): FreePart => {
  const part = parts.find((candidate) => candidate.id === ref);
  if (!part) return { id: ref, kind: 'button', ...FALLBACK_BUTTON, style: {} };
  if (part.kind === 'card') {
    return {
      id: ref,
      kind: 'card',
      variant: (part.appearance['variant'] ?? 'outlined') as CardVariant,
      style: partStyleOf(part.appearance),
    };
  }

  return {
    id: ref,
    kind: 'button',
    variant: (part.appearance['variant'] ?? FALLBACK_BUTTON.variant) as ButtonVariant,
    size: (part.appearance['size'] ?? FALLBACK_BUTTON.size) as ButtonSize,
    style: partStyleOf(part.appearance),
  };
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
              @if (part.kind === 'card') {
                <et-card
                  [attr.data-part-id]="part.id"
                  [variant]="part.variant"
                  [style]="part.style"
                  [class]="node.className"
                  etPart
                >
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </et-card>
              } @else {
                <button
                  [attr.data-part-id]="part.id"
                  [variant]="part.variant"
                  [size]="part.size"
                  [style]="part.style"
                  [disabled]="disabled()"
                  [class]="node.className"
                  class="pointer-events-none"
                  etPart
                  et-button
                  type="button"
                  tabindex="-1"
                >
                  <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children }" />
                </button>
              }
            }
          }
          @case ('logo') {
            @if (logoUrl(); as url) {
              <img [src]="url" [alt]="brand()" [class]="node.className" class="w-auto" />
            } @else {
              <span
                [style.font-family]="headingFont()"
                [style.font-weight]="headingWeight()"
                [class]="node.className"
                class="text-xl font-bold text-et-tone-text"
                >{{ brand() }}</span
              >
            }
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
                class="mb-2 block w-fit rounded-sm bg-et-tone-brand-fill px-1.5 py-0.5 text-xs text-et-tone-brand-on-fill"
                data-set-badge
                >Serverdaten · {{ dataNameOf(node.set) }}</span
              >
            }
            <div
              [class]="node.className"
              [class.outline-2]="dataMarked()"
              [attr.data-set]="node.set"
              [attr.data-set-rows]="node.rows ?? 0"
              class="outline-offset-4 outline-et-tone-brand-fill outline-dashed"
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
              <div
                [attr.aria-label]="node.label || null"
                [attr.data-media]="node.media"
                [attr.data-image]="node.asset ?? null"
                [attr.data-image-state]="node.asset ? 'placeholder' : null"
                [style.aspect-ratio]="ASPECT_RATIO_OF(node.aspect)"
                [class]="node.className"
                class="relative flex flex-col items-center justify-center gap-1 rounded-(--et-radius-lg) border border-dashed border-et-surface-border bg-et-surface-next-background p-(--space-4) text-center text-sm text-et-surface-text-muted"
                role="img"
              >
                @if (node.asset) {
                  <span
                    class="absolute top-2 left-2 rounded-sm bg-et-surface-background px-1.5 py-0.5 text-xs text-et-surface-text-muted"
                    >Platzhalter</span
                  >
                  <span class="text-et-surface-text">{{ node.label }}</span>
                  <span class="text-xs">{{ node.purpose }} {{ node.aspect }}</span>
                } @else {
                  {{ node.label }}
                }
              </div>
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
  imports: [BUTTON_IMPORTS, CARD_IMPORTS, NgTemplateOutlet, PartHostDirective],
  host: {
    class: 'block',
    '[style.container-type]': "contained() ? 'inline-size' : 'normal'",
    '[attr.data-studio-section]': 'sectionScope()',
  },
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
  public contained = input(true, { transform: booleanAttribute });

  public partHosts = viewChildren(PartHostDirective);

  protected readonly ASPECT_RATIO_OF = aspectRatioOf;
  protected shownNodes = computed(() => {
    const parts = this.parts();

    const rows = Object.fromEntries(this.dataSets().map((set) => [set.id, set.rows]));

    return withDataRowsOf(
      withPartIconsOf(this.nodes(), (ref) => parts.find((part) => part.id === ref)?.appearance['icon']),
      rows,
    );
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

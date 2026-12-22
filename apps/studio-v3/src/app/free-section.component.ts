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
  FreeNode,
  FreeTag,
  linkHrefOf,
  partStyleOf,
  triggerChildrenOf,
  withDataRowsOf,
  withPartIconsOf,
} from './free-section';
import { placeholderStyleOf } from './picture-placeholder';
import { aspectRatioOf } from './studio-image';
import { FreeElementDirective } from './free-element.directive';
import { PartHostDirective } from './part-host.directive';
import { PlaceholderLabelDirective } from './placeholder-label.directive';
import { frameBoxOf, SheetTriggerDirective } from './sheet-trigger.directive';
import { placeholderSrcOf } from './picture-placeholder';
import { PICTURE_IMPORTS } from '@ethlete/components';
import { SDK_PART_IMPORTS } from './sdk-part-imports';
import {
  FALLBACK_SDK_PART,
  headlessOf,
  SDK_PARTS,
  SdkPartHeadless,
  SdkPartKind,
  sdkPartRowOf,
  SdkPartTier,
} from './sdk-parts';
import { PartRecord, ProductDataSet, SiteIcons } from './studio-bridge';

type SdkPartInputsOf<TKind extends SdkPartKind> = {
  [TInput in keyof (typeof SDK_PARTS)[TKind]['inputs']]: (typeof SDK_PARTS)[TKind]['inputs'][TInput] extends {
    values: readonly (infer TValue)[];
  }
    ? TValue
    : never;
};

export type FreePart = {
  [TKind in SdkPartKind]: {
    id: string;
    kind: TKind;
    tier?: SdkPartTier;
    inputs: SdkPartInputsOf<TKind>;
    style: Record<string, string>;
  };
}[SdkPartKind];

/** The items of a `carousel` or `scrollable` part: its children, each row of a `studio-repeat` its own item, blank text dropped. */
export const trackItemsOf = (children: readonly FreeNode[]): FreeNode[] =>
  children.flatMap((child) => {
    if (child.kind === 'repeat') return trackItemsOf(child.children);
    if (child.kind === 'text' && !child.text.trim()) return [];

    return [child];
  });

/** The title of one tab or panel: the `aria-label` of the child, else its 1-based position. */
export const itemLabelOf = (node: FreeNode, index: number) => {
  const label =
    node.kind === 'element'
      ? node.label
      : node.kind === 'raw'
        ? (node.attributes.find(([name]) => name === 'aria-label')?.[1] ?? '')
        : '';

  return label.trim() || String(index + 1);
};

const roleOf = (node: FreeNode) => {
  if (node.kind === 'element' && node.role) return { ...node, role: node.role };
  if (node.kind !== 'raw') return null;
  const attribute = (name: string) => node.attributes.find(([key]) => key === name)?.[1];
  const role = attribute('studio-role');

  return role
    ? { role, tag: node.tag as FreeTag, className: attribute('class') ?? '', label: attribute('aria-label') ?? '' }
    : null;
};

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

  const tier = headlessOf(kind, part?.tier) ? { tier: 'headless' as const } : {};

  return { id: ref, kind, ...tier, inputs, style: partStyleOf(appearance) } as FreePart;
};

@Component({
  selector: 'et-free-section',
  template: `
    <ng-template #nodesTpl let-nodes let-inj="injector">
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
                    [attr.data-only]="node.only ?? null"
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
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </button>
                }
                @case ('card') {
                  <et-card
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [variant]="part.inputs.variant"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </et-card>
                }
                @case ('scrollable') {
                  <et-scrollable
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [itemSize]="part.inputs.itemSize"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                    etScrollableButtons
                    etScrollableSnap
                    etScrollableDrag
                    scrollableClass="gap-[var(--track-gap,var(--space-3,1.6rem))] px-(--track-inset) scroll-px-(--track-inset)"
                  >
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </et-scrollable>
                }
                @case ('carousel') {
                  @if (part.tier === 'headless') {
                    <div
                      #partHost="etPart"
                      [attr.data-part-id]="part.id"
                      [attr.data-only]="node.only ?? null"
                      [style]="part.style"
                      [class]="node.className"
                      etCarousel
                      data-part-tier="headless"
                      etPart
                    >
                      @for (child of node.children; track $index) {
                        @switch (child.roleKey) {
                          @case ('carousel.track') {
                            <et-scrollable
                              [itemSize]="part.inputs.itemSize"
                              [class]="child.className"
                              etScrollableSnap
                              etScrollableDrag
                              renderMasks="false"
                              scrollMode="element"
                            >
                              @for (item of child.children; track $index) {
                                <div etCarouselItem>
                                  <ng-container
                                    *ngTemplateOutlet="
                                      nodesTpl;
                                      context: { $implicit: [item], injector: partHost.injector };
                                      injector: partHost.injector
                                    "
                                  />
                                </div>
                              }
                            </et-scrollable>
                          }
                          @default {
                            <ng-container
                              *ngTemplateOutlet="
                                nodesTpl;
                                context: { $implicit: [child], injector: partHost.injector };
                                injector: partHost.injector
                              "
                            />
                          }
                        }
                      }
                    </div>
                  } @else {
                    <et-carousel
                      [attr.data-part-id]="part.id"
                      [attr.data-only]="node.only ?? null"
                      [itemSize]="part.inputs.itemSize"
                      [style]="part.style"
                      [class]="node.className"
                      etPart
                    >
                      <ng-template [etCarouselSlide]="node.children" let-slide>
                        <ng-container
                          *ngTemplateOutlet="nodesTpl; context: { $implicit: [slide], injector: inj }; injector: inj"
                        />
                      </ng-template>
                    </et-carousel>
                  }
                }
                @case ('tabs') {
                  <et-tab-group
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [size]="part.inputs.size"
                    [orientation]="part.inputs.orientation"
                    [fit]="part.inputs.fit"
                    [align]="part.inputs.align"
                    [variant]="part.inputs.variant"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    @for (item of node.children; track $index) {
                      <et-tab [label]="ITEM_LABEL_OF(item, $index)"
                        ><ng-container
                          *ngTemplateOutlet="nodesTpl; context: { $implicit: [item], injector: inj }; injector: inj"
                      /></et-tab>
                    }
                  </et-tab-group>
                }
                @case ('accordion') {
                  <et-accordion-group
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    @for (item of node.children; track $index) {
                      <et-accordion [label]="ITEM_LABEL_OF(item, $index)"
                        ><ng-container
                          *ngTemplateOutlet="nodesTpl; context: { $implicit: [item], injector: inj }; injector: inj"
                      /></et-accordion>
                    }
                  </et-accordion-group>
                }
                @case ('chip') {
                  <et-chip
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </et-chip>
                }
                @case ('badge') {
                  <et-badge
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [variant]="part.inputs.variant"
                    [size]="part.inputs.size"
                    [iconAlignment]="part.inputs.iconAlignment"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </et-badge>
                }
                @case ('avatar') {
                  <et-avatar
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [size]="part.inputs.size"
                    [shape]="part.inputs.shape"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </et-avatar>
                }
                @case ('divider') {
                  <et-divider
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [orientation]="part.inputs.orientation"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </et-divider>
                }
                @case ('breadcrumb') {
                  <et-breadcrumb
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    @for (item of node.children; track $index) {
                      <ng-template etBreadcrumbItemTemplate
                        ><span etBreadcrumbItem
                          ><ng-container
                            *ngTemplateOutlet="
                              nodesTpl;
                              context: { $implicit: [item], injector: inj };
                              injector: inj
                            " /></span
                      ></ng-template>
                    }
                  </et-breadcrumb>
                }
                @case ('pagination') {
                  <et-pagination
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [size]="part.inputs.size"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                    totalPages="12"
                  >
                    <ng-container
                      *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                    />
                  </et-pagination>
                }
                @case ('menu') {
                  <div
                    #menuHost
                    [container]="FRAME_BOX_OF(menuHost)"
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [style]="part.style"
                    [class]="node.className"
                    etMenu
                    etPart
                  >
                    @let split = TRIGGER_CHILDREN_OF(node.children);
                    <button etMenuTrigger et-button type="button" tabindex="-1">
                      <ng-container
                        *ngTemplateOutlet="nodesTpl; context: { $implicit: split.label, injector: inj }; injector: inj"
                      />
                    </button>
                    <ng-template etMenuSurface
                      ><et-menu>
                        @for (link of split.links; track $index) {
                          <a [attr.href]="LINK_HREF_OF(link)" (click)="$event.preventDefault()" et-menu-item
                            ><ng-container
                              *ngTemplateOutlet="
                                nodesTpl;
                                context: { $implicit: link.children, injector: inj };
                                injector: inj
                              "
                          /></a>
                        }</et-menu
                    ></ng-template>
                  </div>
                }
                @case ('navigation-sheet') {
                  <div
                    [attr.data-part-id]="part.id"
                    [attr.data-only]="node.only ?? null"
                    [style]="part.style"
                    [class]="node.className"
                    etPart
                  >
                    @let split = TRIGGER_CHILDREN_OF(node.children);
                    <button [etSheetTrigger]="surface" et-button type="button" tabindex="-1">
                      <ng-container
                        *ngTemplateOutlet="nodesTpl; context: { $implicit: split.label, injector: inj }; injector: inj"
                      />
                    </button>
                    <ng-template #surface
                      ><et-overlay-main
                        ><et-overlay-body
                          ><nav class="flex flex-col items-stretch gap-1 p-4">
                            @for (link of split.links; track $index) {
                              <a
                                [attr.href]="LINK_HREF_OF(link)"
                                (click)="$event.preventDefault()"
                                et-button
                                variant="transparent"
                                ><ng-container
                                  *ngTemplateOutlet="
                                    nodesTpl;
                                    context: { $implicit: link.children, injector: inj };
                                    injector: inj
                                  "
                              /></a>
                            }</nav></et-overlay-body></et-overlay-main
                    ></ng-template>
                  </div>
                }
              }
              <!-- /sdk-part-hosts -->
            }
          }
          @case ('raw') {
            <ng-container *etFreeElement="node">
              <ng-container
                *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
              />
            </ng-container>
          }
          @case ('logo') {
            <studio-logo
              [attr.data-only]="node.only ?? null"
              [class]="node.className"
              class="inline-flex h-10 items-center"
            >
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
              [attr.data-only]="node.only ?? null"
              [style]="icon(node.name)"
              [class]="node.className"
              class="inline-block size-[var(--studio-icon-size,1.2em)] shrink-0 bg-current"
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
              [attr.data-only]="node.only ?? null"
              [class]="node.className"
              [class.outline-2]="dataMarked()"
              [class.outline-dashed]="dataMarked()"
              [attr.data-set]="node.set"
              [attr.data-set-rows]="node.rows ?? 0"
              class="outline-offset-4 outline-et-tone-brand-fill"
            >
              <ng-container
                *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
              />
            </div>
          }
          @case ('row') {
            <span [attr.data-row]="node.value" class="contents">
              <ng-container
                *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
              />
            </span>
          }
          @case ('media') {
            <!-- The section's CSS styles its own plain class names (.block) on every descendant: Studio's utilities on
                 these hosts take a data-attribute variant, which no section class can match. -->
            @if (node.media === 'image') {
              <et-picture
                [attr.data-only]="node.only ?? null"
                [attr.data-image]="node.asset ?? null"
                [attr.data-image-state]="node.asset && images()[node.asset] ? 'real' : 'placeholder'"
                [attr.title]="node.asset ? node.label + ' · ' + node.purpose + ' ' + node.aspect : node.label"
                [defaultSrc]="
                  (node.asset && images()[node.asset]) ||
                  PLACEHOLDER_SRC_OF({ id: node.asset ?? node.label, aspect: node.aspect })
                "
                [alt]="node.label"
                [aspectRatio]="ASPECT_RATIO_OF(node.aspect)"
                [class]="node.className"
                [etPlaceholderLabel]="node.asset && images()[node.asset] ? null : node.label"
                [fit]="node.fit ?? 'cover'"
                class="rounded-(--et-radius-lg) data-image-state:block data-image-state:w-full data-image-state:overflow-hidden"
              />
            } @else {
              <studio-media
                [attr.data-only]="node.only ?? null"
                [attr.aria-label]="node.label || null"
                [attr.data-media]="node.media"
                [style.aspect-ratio]="ASPECT_RATIO_OF(node.aspect)"
                [style]="PLACEHOLDER_STYLE_OF(node.label)"
                [attr.title]="node.label"
                [class]="node.className"
                [class.aspect-video]="node.media === 'video' && !node.aspect"
                class="rounded-(--et-radius-lg) data-media:relative data-media:block data-media:overflow-hidden"
                role="img"
              >
                <span
                  class="top-1.5 left-1.5 max-w-[calc(100%-1.2rem)] rounded-sm bg-black/55 px-1 py-px font-sans text-[1rem] leading-tight text-white data-placeholder-label:absolute data-placeholder-label:truncate"
                  data-placeholder-label
                  >{{ node.label }}</span
                >
              </studio-media>
            }
          }
          @case ('role') {
            <!-- sdk-part-roles -->
            @switch (node.roleKey) {
              @case ('carousel.previous') {
                <button [class]="node.className" etCarouselPrevious>
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </button>
              }
              @case ('carousel.next') {
                <button [class]="node.className" etCarouselNext>
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </button>
              }
            }
            <!-- /sdk-part-roles -->
          }
          @case ('element') {
            @switch (node.tag) {
              @case ('div') {
                <div
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </div>
              }
              @case ('section') {
                <section
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </section>
              }
              @case ('header') {
                <header
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </header>
              }
              @case ('footer') {
                <footer
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </footer>
              }
              @case ('nav') {
                <nav
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </nav>
              }
              @case ('main') {
                <main
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </main>
              }
              @case ('article') {
                <article
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </article>
              }
              @case ('aside') {
                <aside
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </aside>
              }
              @case ('ul') {
                <ul
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </ul>
              }
              @case ('ol') {
                <ol
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </ol>
              }
              @case ('li') {
                <li
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </li>
              }
              @case ('h1') {
                <h1
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </h1>
              }
              @case ('h2') {
                <h2
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </h2>
              }
              @case ('h3') {
                <h3
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </h3>
              }
              @case ('h4') {
                <h4
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </h4>
              }
              @case ('p') {
                <p [class]="node.className" [attr.data-only]="node.only ?? null" [attr.aria-label]="node.label || null">
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </p>
              }
              @case ('span') {
                <span
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </span>
              }
              @case ('strong') {
                <strong
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </strong>
              }
              @case ('em') {
                <em
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </em>
              }
              @case ('small') {
                <small
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </small>
              }
              @case ('figure') {
                <figure
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </figure>
              }
              @case ('figcaption') {
                <figcaption
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </figcaption>
              }
              @case ('blockquote') {
                <blockquote
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </blockquote>
              }
              @case ('time') {
                <time
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                  [attr.datetime]="node.datetime ?? null"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </time>
              }
              @case ('a') {
                <a
                  [class]="node.className"
                  [attr.data-only]="node.only ?? null"
                  [attr.aria-label]="node.label || null"
                  [attr.href]="node.href ?? null"
                  (click)="$event.preventDefault()"
                  tabindex="-1"
                >
                  <ng-container
                    *ngTemplateOutlet="nodesTpl; context: { $implicit: node.children, injector: inj }; injector: inj"
                  />
                </a>
              }
              @case ('br') {
                <br [class]="node.className" [attr.data-only]="node.only ?? null" />
              }
              @case ('hr') {
                <hr [class]="node.className" [attr.data-only]="node.only ?? null" />
              }
            }
          }
        }
      }
    </ng-template>
    <ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: shownNodes(), injector: null }" />
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    SDK_PART_IMPORTS,
    PICTURE_IMPORTS,
    NgTemplateOutlet,
    FreeElementDirective,
    PartHostDirective,
    PlaceholderLabelDirective,
    SheetTriggerDirective,
  ],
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
  protected readonly ITEM_LABEL_OF = itemLabelOf;
  protected readonly FRAME_BOX_OF = frameBoxOf;
  protected readonly LINK_HREF_OF = linkHrefOf;
  protected readonly TRIGGER_CHILDREN_OF = triggerChildrenOf;
  protected readonly PLACEHOLDER_STYLE_OF = placeholderStyleOf;
  protected readonly PLACEHOLDER_SRC_OF = placeholderSrcOf;
  protected shownNodes = computed(() => {
    const parts = this.parts();

    const rows = Object.fromEntries(this.dataSets().map((set) => [set.id, set.rows]));

    const withSlides = (
      node: FreeNode,
      headless?: { kind: string; block: SdkPartHeadless; direct: boolean },
    ): FreeNode => {
      if (!('children' in node)) return node;
      const record = node.kind === 'part' ? parts.find((part) => part.id === node.ref) : undefined;
      const block = record ? headlessOf(record.kind, record.tier) : undefined;
      const inside =
        node.kind === 'part' ? (record && block ? { kind: record.kind, block, direct: true } : undefined) : headless;
      const childScope = inside && node.kind !== 'part' ? { ...inside, direct: false } : inside;
      const own = roleOf(node);
      const role = own && headless ? headless.block.roles[own.role] : undefined;
      const placed = role && (role.place === 'anywhere' || headless?.direct);
      const children = node.children.map((child) => withSlides(child, childScope));
      if (own && role && placed && headless) {
        return {
          kind: 'role',
          roleKey: `${headless.kind}.${own.role}`,
          tag: own.tag,
          className: own.className,
          label: own.label,
          children: role.each ? trackItemsOf(children) : children,
        };
      }
      const shape = record !== undefined && !block ? sdkPartRowOf(record.kind)?.shape : undefined;
      const slides = shape === 'template' || shape === 'items' || shape === 'wrapped';

      return { ...node, children: slides ? trackItemsOf(children) : children } as FreeNode;
    };

    return withDataRowsOf(
      withPartIconsOf(this.nodes(), (ref) => parts.find((part) => part.id === ref)?.appearance['icon']),
      rows,
    ).map((node) => withSlides(node));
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

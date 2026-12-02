import { Component, ViewEncapsulation, input, signal } from '@angular/core';
import { AutoSurfaceDirective, ProvideColorDirective, ProvideSurfaceDirective } from '@ethlete/core';
import { ButtonComponent } from '../../button/button.component';
import { IconDirective, PLUS_ICON, provideIcons } from '../../icon';
import { COLLAPSE_IMPORTS } from '../../collapse/collapse.imports';
import { ACCORDION_IMPORTS } from '../accordion.imports';

@Component({
  selector: 'et-sb-accordion',
  template: `
    <div [etProvideSurface]="surface()" class="text-medium flex flex-col gap-8 p-8 font-sans">
      <et-accordion-group
        [autoCloseOthers]="autoCloseOthers()"
        [preventCloseLast]="preventCloseLast()"
        [lastDivider]="lastDivider()"
        [style.max-inline-size.px]="560"
      >
        <et-accordion label="How long does shipping take?" isOpenByDefault>
          Orders leave the warehouse within a day and arrive in two to four working days. Everything after that is the
          courier's estimate, which you get by mail as soon as the parcel is scanned.
        </et-accordion>

        <!-- A label template instead of the plain label input, plus a hint on the right. -->
        <et-accordion>
          <ng-template etAccordionLabel> Returns <span class="text-small font-normal">(30 days)</span> </ng-template>
          <ng-template etAccordionHint>3 items</ng-template>

          Send anything back within 30 days. The parcel includes a prepaid label; drop it at any pickup point and the
          refund follows within a week of it arriving.
        </et-accordion>

        <et-accordion label="Do you ship outside the EU?" disabled>
          Not yet - which is why this header refuses to open. It stays focusable and is announced as disabled rather
          than being skipped over.
        </et-accordion>
      </et-accordion-group>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, ProvideSurfaceDirective],
})
export class AccordionStorybookComponent {
  public surface = input('dark');
  public autoCloseOthers = input(false);
  public preventCloseLast = input(false);
  public lastDivider = input(false);
}

@Component({
  selector: 'et-sb-accordion-scroll',
  template: `
    <div [etProvideSurface]="surface()" class="text-medium max-w-[480px] space-y-4 p-8 font-sans">
      <button (click)="isOpen.set(true)" et-button type="button">Open programmatically</button>
      <div class="h-[240px] overflow-y-auto" aria-label="Match details" role="region">
        <div class="h-[240px] space-y-4">
          <h2 class="text-large font-semibold">Match details</h2>
          <p>Round of 16 · Full time</p>
        </div>
        <et-accordion [(isOpen)]="isOpen" [scrollOnOpen]="scrollOnOpen()" label="Competition Journey">
          <ol class="min-h-[320px] space-y-4">
            <li>Group stage · Won 2–0</li>
            <li>Group stage · Drew 1–1</li>
            <li>Group stage · Won 3–1</li>
            <li>Round of 16 · Won 2–1</li>
          </ol>
        </et-accordion>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, ButtonComponent, ProvideSurfaceDirective],
})
export class AccordionScrollStorybookComponent {
  public surface = input('dark');
  public scrollOnOpen = input<boolean>();
  protected isOpen = signal(false);
}

@Component({
  selector: 'et-sb-accordion-fixed-header',
  template: `
    <div [etProvideSurface]="surface()" class="text-medium font-sans">
      <header
        class="fixed inset-x-0 top-0 z-20 flex h-[64px] items-center px-8 font-semibold"
        style="background: var(--et-surface-background)"
      >
        Fixed header bar
      </header>
      <nav
        class="sticky top-[64px] z-10 flex h-[48px] items-center px-8"
        style="background: var(--et-surface-background)"
        aria-label="Sections"
      >
        Sticky section nav
      </nav>
      <div [style.max-inline-size.px]="560" class="space-y-4 p-8 pt-[96px] pb-0">
        @for (item of ITEMS; track item) {
          <et-accordion [label]="'Item ' + item">
            <p class="h-[80px]">Short panel for item {{ item }}.</p>
          </et-accordion>
        }
        <et-accordion [scrollOnOpen]="scrollOnOpen()" label="Long item">
          <ol class="space-y-4">
            @for (line of LONG_PANEL; track line) {
              <li class="h-[120px]">Long panel line {{ line }}</li>
            }
          </ol>
        </et-accordion>
        <et-accordion [scrollOnOpen]="scrollOnOpen()" label="Bottom item">
          <ol class="space-y-4">
            @for (line of LONG_PANEL; track line) {
              <li class="h-[120px]">Bottom panel line {{ line }}</li>
            }
          </ol>
        </et-accordion>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, ProvideSurfaceDirective],
  styles: `
    html {
      scroll-padding-top: 112px;
    }
  `,
})
export class AccordionFixedHeaderStorybookComponent {
  public surface = input('dark');
  public scrollOnOpen = input<boolean>();

  protected readonly ITEMS = Array.from({ length: 23 }, (_, index) => index + 1);
  protected readonly LONG_PANEL = Array.from({ length: 20 }, (_, index) => index + 1);
}

let creationOrder = 0;

/** Stands in for something worth deferring - it records when, and in which order, it was constructed. */
@Component({
  selector: 'et-sb-accordion-expensive',
  template: `<p class="text-small">
    The {{ label() }} content was constructed #{{ ordinal() }}, at {{ constructedAt() }}.
  </p>`,
  encapsulation: ViewEncapsulation.None,
})
export class AccordionExpensiveStorybookComponent {
  public label = input('');
  protected ordinal = signal(++creationOrder);
  protected constructedAt = signal(new Date().toISOString().slice(11, 23));
}

@Component({
  selector: 'et-sb-accordion-lazy',
  template: `
    <div [etProvideSurface]="surface()" class="text-medium flex flex-col gap-8 p-8 font-sans">
      <et-accordion-group [style.max-inline-size.px]="560">
        <et-accordion label="Projected content (created up front)">
          <et-sb-accordion-expensive label="projected" />
        </et-accordion>

        <et-accordion label="Deferred content (created on first expand)">
          <ng-template etAccordionContent>
            <et-sb-accordion-expensive label="deferred" />
          </ng-template>
        </et-accordion>
      </et-accordion-group>

      <p class="text-small">
        Both panels hold the same component. Open the second one and watch its "constructed at" stamp: it only exists
        from the first expand onwards, while the first panel's stamp is as old as the page.
      </p>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, ProvideSurfaceDirective, AccordionExpensiveStorybookComponent],
})
export class AccordionLazyStorybookComponent {
  public surface = input('dark');
}

@Component({
  selector: 'et-sb-accordion-headless',
  template: `
    <div [etProvideSurface]="surface()" class="text-medium p-8 font-sans">
      <div [style.max-inline-size.px]="560" class="et-sb-steps" etAccordionGroup etProvideColor="brand" autoCloseOthers>
        @for (step of STEPS; track step.title; let index = $index) {
          <div #accordion="etAccordion" class="et-sb-step" etAccordion etAutoSurface>
            <h3 class="et-sb-step-heading">
              <button class="et-sb-step-trigger" etAccordionTrigger type="button">
                <span class="et-sb-step-number">{{ index + 1 }}</span>
                <span class="et-sb-step-text">
                  <span class="et-sb-step-title">{{ step.title }}</span>
                  <span class="et-sb-step-summary">{{ step.summary }}</span>
                </span>
                <i class="et-sb-step-icon" etIcon="et-plus"></i>
              </button>
            </h3>

            <div class="et-sb-step-panel" etAccordionPanel>
              <div class="et-sb-step-clip">
                <p class="et-sb-step-body">{{ step.body }}</p>
              </div>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, ProvideSurfaceDirective, ProvideColorDirective, AutoSurfaceDirective, IconDirective],
  providers: [provideIcons(PLUS_ICON)],
  styles: `
    .et-sb-steps {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .et-sb-step {
      border-radius: 16px;
      background: var(--et-surface-background);
      box-shadow: inset 0 0 0 1px transparent;
      transition:
        background-color 120ms ease,
        box-shadow 160ms ease;

      &:has(> .et-sb-step-heading > .et-sb-step-trigger:hover) {
        background: color-mix(in srgb, var(--et-surface-tint) 6%, var(--et-surface-background));
      }

      &[data-open] {
        box-shadow: inset 0 0 0 1px var(--et-tone-fill);
      }
    }

    .et-sb-step-heading {
      margin: 0;
    }

    .et-sb-step-trigger {
      display: flex;
      align-items: center;
      gap: 14px;
      inline-size: 100%;
      padding: 14px 16px;
      border: 0;
      border-radius: 16px;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;

      &:focus-visible {
        outline: 2px solid light-dark(var(--et-tone-text, currentColor), var(--et-tone-fill, currentColor));
        outline-offset: 2px;
      }
    }

    .et-sb-step-number {
      display: grid;
      flex: none;
      place-items: center;
      inline-size: 32px;
      block-size: 32px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--et-tone-fill) 18%, transparent);
      color: var(--et-tone-fill);
      font-weight: 600;
      transition:
        background-color 160ms ease,
        color 160ms ease;

      [aria-expanded='true'] & {
        background: var(--et-tone-fill);
        color: var(--et-tone-on-fill);
      }
    }

    .et-sb-step-text {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 2px;
      min-inline-size: 0;
    }

    .et-sb-step-title {
      font-weight: 600;
    }

    .et-sb-step-summary {
      color: var(--et-surface-text-muted);
      font-size: 1.3rem;
    }

    .et-sb-step-icon {
      flex: none;
      inline-size: 16px;
      block-size: 16px;
      color: var(--et-surface-text-muted);

      [aria-expanded='true'] & {
        rotate: 45deg;
        color: var(--et-tone-fill);
      }
    }

    .et-sb-step-panel {
      display: grid;
      grid-template-rows: 0fr;
      opacity: 0;

      &[data-open] {
        grid-template-rows: 1fr;
        opacity: 1;
      }
    }

    .et-sb-step-clip {
      min-block-size: 0;
      overflow: hidden;
    }

    .et-sb-step-body {
      margin: 0;
      padding: 0 16px 16px 62px;
      color: var(--et-surface-text-muted);
    }

    @media (prefers-reduced-motion: no-preference) {
      .et-sb-step[data-can-animate] {
        .et-sb-step-panel {
          transition:
            grid-template-rows 360ms cubic-bezier(0.2, 0, 0, 1),
            opacity 240ms ease;
        }

        .et-sb-step-icon {
          transition:
            rotate 360ms cubic-bezier(0.2, 0, 0, 1),
            color 160ms ease;
        }
      }
    }
  `,
})
export class AccordionHeadlessStorybookComponent {
  public surface = input('dark');

  protected readonly STEPS = [
    {
      title: 'Create your account',
      summary: 'Email and a password',
      body: 'The directives only own the open state, the ids and the inert panel. Every pixel here - the cards, the numbers, the plus that turns into a cross - is this template.',
    },
    {
      title: 'Pick a plan',
      summary: 'Switch any time',
      body: 'The panel stays mounted and animates its own grid track and opacity off data-open, gated on data-can-animate so an initially open step does not animate in.',
    },
    {
      title: 'Invite your team',
      summary: 'Optional',
      body: 'autoCloseOthers on the group keeps one step open at a time, and the arrow keys move between the headers.',
    },
  ];
}

@Component({
  selector: 'et-sb-accordion-tokens',
  template: `
    <div class="text-medium flex flex-col gap-8 p-8 font-sans" etProvideSurface="dark">
      <et-accordion-group
        [style.max-inline-size.px]="560"
        style="
          --et-accordion-header-hover: transparent;
          --et-accordion-header-active: transparent;
          --et-accordion-header-padding-inline: 3px;
          --et-accordion-header-padding-inline-end: 17px;
        "
      >
        <et-accordion label="Label at 3px, chevron at 17px, no hover fill" isOpenByDefault>
          The trigger fill is transparent on hover and press, and the label and chevron insets differ.
        </et-accordion>
        <et-accordion label="Second item">Second panel.</et-accordion>
      </et-accordion-group>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, ProvideSurfaceDirective],
})
export class AccordionTokensStorybookComponent {}

@Component({
  selector: 'et-sb-accordion-config',
  template: `
    <div class="text-medium flex flex-col gap-8 p-8 font-sans" etProvideSurface="dark">
      <et-accordion-group [style.max-inline-size.px]="560">
        <et-accordion label="Provider default">The last hairline comes from provideAccordionConfig.</et-accordion>
        <et-accordion label="Last item">Last panel.</et-accordion>
      </et-accordion-group>

      <et-accordion-group [lastDivider]="false" [style.max-inline-size.px]="560">
        <et-accordion label="Explicit false">The input wins over the provider.</et-accordion>
        <et-accordion label="Last item">Last panel.</et-accordion>
      </et-accordion-group>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, ProvideSurfaceDirective],
})
export class AccordionConfigStorybookComponent {}

@Component({
  selector: 'et-sb-accordion-hidden-parent',
  template: `
    <div [style.visibility]="hiddenParent() ? 'hidden' : 'visible'" class="max-w-[480px] space-y-4 p-8 font-sans">
      <et-accordion label="Open accordion" isOpenByDefault>
        <p data-test="accordion-content">Accordion content</p>
      </et-accordion>
      <et-collapse open>
        <p data-test="collapse-content">Collapse content</p>
      </et-collapse>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ACCORDION_IMPORTS, COLLAPSE_IMPORTS],
})
export class AccordionHiddenParentStorybookComponent {
  public hiddenParent = input(true);
}

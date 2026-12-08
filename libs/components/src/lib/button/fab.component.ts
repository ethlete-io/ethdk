import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import { createCanAnimateSignal, ProvideColorDirective } from '@ethlete/core';
import { FocusRingDirective } from '../focus-ring';
import { SpinnerComponent } from '../loader';
import { ButtonStylesDirective } from './button-styles.directive';
import {
  BUTTON_ICON_ALIGNMENTS,
  BUTTON_SIZES,
  BUTTON_SPINNER_CONFIG,
  BUTTON_VARIANTS,
  ButtonIconAlignment,
  ButtonSize,
  ButtonVariant,
} from './button.types';
import { ButtonDirective } from './headless';

/**
 * A floating action button that can expand to show its label next to the icon. Put it on a
 * `button` as `et-fab`.
 */
@Component({
  selector: '[et-fab]',
  template: `
    @if (iconAlignment() === 'start') {
      <div class="et-fab-icon">
        <ng-container *ngTemplateOutlet="iconTpl" />
      </div>
    }
    <div class="et-fab-contents">
      <div class="et-fab-contents-inner"><ng-content /></div>
    </div>
    @if (iconAlignment() === 'end') {
      <div class="et-fab-icon">
        <ng-container *ngTemplateOutlet="iconTpl" />
      </div>
    }

    @if (buttonDir.isLoading()) {
      <div class="et-button-loader" aria-hidden="true">
        <et-spinner
          [diameter]="spinnerConfig().diameter"
          [strokeWidth]="spinnerConfig().strokeWidth"
          [track]="buttonDir.hasProgress()"
          [value]="buttonDir.currentProgress()"
          class="et-button-loader-spinner"
        />
      </div>
    }

    <ng-template #iconTpl>
      <ng-content select="[etIcon]" />
    </ng-template>
  `,
  styleUrl: './fab.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [NgTemplateOutlet, SpinnerComponent],
  hostDirectives: [
    {
      directive: ButtonDirective,
      inputs: ['disabled', 'loading', 'progress', 'type'],
    },
    ButtonStylesDirective,
    FocusRingDirective,
    {
      directive: ProvideColorDirective,
      inputs: ['etProvideColor:color'],
    },
  ],
  host: {
    class: 'et-fab',
    '[attr.data-variant]': 'variant()',
    '[attr.data-size]': 'size()',
    '[attr.data-expanded]': 'expandedAttr()',
    '[attr.data-icon-alignment]': 'iconAlignment()',
    '[attr.data-can-animate]': 'canAnimate.state() || null',
  },
})
export class FabComponent {
  protected buttonDir = inject(ButtonDirective);

  public variant = input<ButtonVariant>(BUTTON_VARIANTS.FILLED);
  public size = input<ButtonSize>(BUTTON_SIZES.MD);
  public expanded = input(false, { transform: booleanAttribute });
  public iconAlignment = input<ButtonIconAlignment>(BUTTON_ICON_ALIGNMENTS.START);

  public canAnimate = createCanAnimateSignal();

  public spinnerConfig = computed(() => BUTTON_SPINNER_CONFIG[this.size()]);

  public expandedAttr = computed(() => (this.expanded() ? true : null));
}

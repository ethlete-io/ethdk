import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  Injector,
  TemplateRef,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { AutoSurfaceDirective, COLOR_PROVIDER, ProvideColorDirective } from '@ethlete/core';
import { ToggletipContent } from './headless/toggletip.types';

/**
 * The default toggletip bubble that renders the `content` of an `[etToggletip]`. Created by the
 * directive, not placed by hand.
 */
@Component({
  selector: 'et-toggletip',
  templateUrl: './toggletip.component.html',
  styleUrl: './toggletip.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [NgTemplateOutlet],
  hostDirectives: [ProvideColorDirective, AutoSurfaceDirective],
  host: {
    class: 'et-toggletip',
    '[attr.id]': 'toggletipId()',
    '[attr.data-has-template]': 'hasTemplate() || null',
  },
})
export class ToggletipComponent {
  private ownColorProvider = inject(ProvideColorDirective);
  private triggerColorProvider = inject(COLOR_PROVIDER, { optional: true, skipSelf: true });
  protected injector = inject(Injector);

  public toggletipId = input.required<string>();
  protected contentId = input.required<string>();
  public content = input.required<ToggletipContent>();
  public colorProvider = input.required<ProvideColorDirective | null>();

  public hasTemplate = computed(() => this.content() instanceof TemplateRef);
  public contentText = computed<string | null>(() => {
    const content = this.content();
    return typeof content === 'string' ? content : null;
  });
  public contentTemplate = computed<TemplateRef<unknown> | null>(() => {
    const content = this.content();
    return content instanceof TemplateRef ? content : null;
  });

  constructor() {
    inject(AutoSurfaceDirective).matchOverlaySurface();

    effect(() => {
      const providedColor = this.colorProvider() ?? this.triggerColorProvider ?? null;

      untracked(() => {
        if (providedColor) {
          this.ownColorProvider.syncWithProvider(providedColor);
        }
      });
    });
  }
}

import { Component, computed, input, signal, viewChildren, ViewEncapsulation } from '@angular/core';
import {
  BUTTON_IMPORTS,
  CHECKBOX_IMPORTS,
  CHOICE_FIELD_IMPORTS,
  FORM_FIELD_IMPORTS,
  INPUT_IMPORTS,
} from '@ethlete/components';
import { provideFrameThemes } from '../canvas/frame-themes';
import { siteStyleOf } from './direction-theme';
import { sectionNameAt, SiteSectionDirective } from './site-section.directive';
import { Direction } from './studio-state';
import { facesOfDirection, TypeFaceComponent } from './type-face.component';

const LETTERS = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789'];

@Component({
  selector: 'et-richtung-view',
  template: `
    @let colors = direction().colors;
    <div
      [style]="style()"
      class="et-color--inherited et-surface--direction grid flex-1 grid-cols-3 bg-et-surface-background text-2xl text-et-surface-text"
      etSiteSection="Hintergrund"
    >
      <div
        class="flex flex-col justify-end bg-(--et-tone-fill-rest) p-8 text-(--et-tone-on-fill-rest)"
        etSiteSection="Primär"
      >
        <span class="font-semibold">Primär</span>
        <span>{{ colors.primary }}</span>
      </div>
      <div class="col-span-2 flex flex-col justify-between gap-6 p-8">
        <div class="grid grid-cols-2 gap-8">
          <div class="flex flex-col">
            <span class="font-semibold">Hintergrund</span>
            <span>{{ colors.background }}</span>
          </div>
          <div class="flex flex-col" etSiteSection="Textfarbe">
            <span class="font-semibold">Textfarbe</span>
            <span>{{ colors.text }}</span>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-8">
          @for (face of faces(); track face.role) {
            <et-type-face [face]="face" [lines]="LETTERS" [etSiteSection]="face.role" />
          }
        </div>
        <div class="grid grid-cols-2 items-end gap-8">
          <div class="flex items-end gap-4" etSiteSection="Ecken">
            <div
              class="size-[9.4rem] shrink-0 rounded-(--et-radius-lg) border-3 border-(--et-surface-text) bg-(--et-surface-next-background) [zoom:1.5]"
            ></div>
            <div class="flex flex-col">
              <span class="font-semibold">Ecken</span>
              <span>{{ direction().radius }} px</span>
            </div>
          </div>
          <div class="flex flex-col gap-3 [zoom:1.5]" inert>
            <et-form-field size="lg" etSiteSection="Eingabefeld">
              <et-input aria-label="Eingabefeld" value="Eingabe" />
            </et-form-field>
            <et-choice-field size="lg" etSiteSection="Auswahl">
              <et-checkbox [checked]="true" />
              <et-label>Auswahl</et-label>
            </et-choice-field>
          </div>
        </div>
        <div class="grid grid-cols-2 items-center justify-items-start gap-8" inert>
          <button class="[zoom:1.5]" et-button type="button" size="xl" etSiteSection="Button gefüllt">Gefüllt</button>
          <button class="[zoom:1.5]" et-button type="button" size="xl" variant="outline" etSiteSection="Button Umriss">
            Umriss
          </button>
        </div>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    CHECKBOX_IMPORTS,
    CHOICE_FIELD_IMPORTS,
    FORM_FIELD_IMPORTS,
    INPUT_IMPORTS,
    SiteSectionDirective,
    TypeFaceComponent,
  ],
  // Without it a field takes the surface registered for Studio's own shell, not the direction's variables.
  providers: provideFrameThemes(signal(null)),
  host: { class: 'flex flex-col' },
})
export class RichtungViewComponent {
  public direction = input.required<Direction>();
  private sections = viewChildren(SiteSectionDirective);

  protected readonly LETTERS = LETTERS;
  protected style = computed(() => siteStyleOf(this.direction(), { palette: null, typography: null, spacing: null }));
  protected faces = computed(() => facesOfDirection(this.direction()));

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}

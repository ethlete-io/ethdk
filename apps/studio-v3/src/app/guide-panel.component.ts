import { Component, computed, input, model, output, signal, ViewEncapsulation } from '@angular/core';
import {
  BUTTON_IMPORTS,
  DESCRIPTION_IMPORTS,
  FORM_FIELD_IMPORTS,
  INPUT_IMPORTS,
  RADIO_GROUP_IMPORTS,
} from '@ethlete/components';
import { FigmaSectionComponent } from './figma-section.component';
import {
  AUDIENCES,
  GUIDE_STEPS,
  GuideStep,
  Mood,
  moodById,
  MOODS,
  NO_FEELING,
  SAMPLE_BRAND,
  START_CASES,
  START_WHY,
} from './guide.data';

@Component({
  selector: 'et-guide-panel',
  template: `
    @switch (step()) {
      @case ('start') {
        <et-figma-section heading="Was möchtest du gestalten?">
          <et-form-field>
            <et-input [(value)]="idea" aria-label="Was möchtest du gestalten?" />
          </et-form-field>
        </et-figma-section>
        <et-figma-section heading="Was hast du schon?">
          <et-radio-group [(value)]="startCase" aria-label="Was hast du schon?">
            @for (option of CASES; track option.id) {
              <et-radio [value]="option.id" [disabled]="!option.active" variant="card">
                {{ option.name }}
                <et-description>{{ option.hint }}</et-description>
              </et-radio>
            }
          </et-radio-group>
        </et-figma-section>
        <et-figma-section heading="Empfehlung">
          <span class="text-sm font-semibold text-et-tone-brand-text">{{ CASES[0]!.name }}</span>
          <span class="text-sm">{{ START_WHY }}</span>
        </et-figma-section>
      }
      @case ('fragen') {
        <et-figma-section heading="Für wen ist die Marke?">
          <et-radio-group [(value)]="audience" aria-label="Für wen ist die Marke?">
            @for (option of AUDIENCES; track option.id) {
              <et-radio [value]="option.id">{{ option.name }}</et-radio>
            }
          </et-radio-group>
        </et-figma-section>
        <et-figma-section heading="Wie soll sie wirken?">
          <et-radio-group [(value)]="feeling" aria-label="Wie soll sie wirken?">
            @for (option of MOODS; track option.id) {
              <et-radio [value]="option.id">
                {{ option.name }}
                @if (option.id === suggested().id) {
                  <span class="text-et-tone-brand-text">Empfehlung</span>
                }
              </et-radio>
            }
            <et-radio [value]="NO_FEELING">Weiß ich nicht, empfiehl mir was</et-radio>
          </et-radio-group>
        </et-figma-section>
        <et-figma-section heading="Empfehlung">
          <span class="text-sm font-semibold text-et-tone-brand-text">{{ suggested().name }}</span>
          <span class="text-sm">{{ suggested().why }}</span>
        </et-figma-section>
      }
      @default {
        <et-figma-section heading="Empfehlung">
          <span class="text-sm font-semibold text-et-tone-brand-text">{{ recommended().name }}</span>
          <span class="text-sm">{{ recommended().why }}</span>
        </et-figma-section>
        @if (chosen(); as mood) {
          <et-figma-section heading="Aktuell">
            <span class="text-sm">{{ mood.name }}</span>
          </et-figma-section>
        }
      }
    }
    @if (nextLabel(); as label) {
      <div class="px-4 py-3">
        <button (click)="next.emit()" class="w-full" et-button type="button">{{ label }}</button>
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    DESCRIPTION_IMPORTS,
    FORM_FIELD_IMPORTS,
    INPUT_IMPORTS,
    RADIO_GROUP_IMPORTS,
    FigmaSectionComponent,
  ],
  host: { class: 'flex flex-col' },
})
export class GuidePanelComponent {
  public step = input.required<GuideStep>();
  public recommended = input.required<Mood>();
  public chosen = input<Mood | null>(null);
  public audience = model<string | null>(null);
  public feeling = model<string | null>(null);
  public next = output();

  protected readonly CASES = START_CASES;
  protected readonly AUDIENCES = AUDIENCES;
  protected readonly MOODS = MOODS;
  protected readonly NO_FEELING = NO_FEELING;
  protected readonly START_WHY = START_WHY;

  protected idea = signal(SAMPLE_BRAND.idea);
  protected startCase = signal<unknown>('nichts');

  protected suggested = computed(() =>
    moodById(AUDIENCES.find((option) => option.id === this.audience())?.mood ?? 'frisch'),
  );
  protected nextLabel = computed(() => GUIDE_STEPS.find((candidate) => candidate.id === this.step())?.next ?? '');
}

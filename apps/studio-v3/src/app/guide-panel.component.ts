import { Component, computed, input, model, output, signal, ViewEncapsulation } from '@angular/core';
import {
  BUTTON_IMPORTS,
  DESCRIPTION_IMPORTS,
  FORM_FIELD_IMPORTS,
  CHECKBOX_IMPORTS,
  CHOICE_FIELD_IMPORTS,
  INPUT_IMPORTS,
  RADIO_GROUP_IMPORTS,
} from '@ethlete/components';
import { FigmaSectionComponent } from './figma-section.component';
import {
  AUDIENCES,
  GUIDE_STEPS,
  GuideStep,
  Mood,
  MOODS,
  NO_AUDIENCE,
  NO_FEELING,
  SAMPLE_BRAND,
  START_CASES,
  START_WHY,
} from './guide.data';

const toggled = (current: string[], pick: { id: string; none: string }) => {
  const { id, none } = pick;
  if (current.includes(id)) return current.filter((item) => item !== id);

  return id === none ? [id] : [...current.filter((item) => item !== none), id];
};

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
          @for (option of AUDIENCES; track option.id) {
            <et-choice-field>
              <et-checkbox [checked]="audiences().includes(option.id)" (checkedChange)="toggleAudience(option.id)" />
              <et-label>{{ option.name }}</et-label>
            </et-choice-field>
          }
        </et-figma-section>
        <et-figma-section heading="Wie soll sie wirken?">
          @for (option of MOODS; track option.id) {
            <et-choice-field>
              <et-checkbox [checked]="feelings().includes(option.id)" (checkedChange)="toggleFeeling(option.id)" />
              <et-label>
                {{ option.name }}
                @if (option.id === recommended().id) {
                  <span class="text-et-tone-brand-text">Empfehlung</span>
                }
              </et-label>
            </et-choice-field>
          }
          <et-choice-field>
            <et-checkbox [checked]="feelings().includes(NO_FEELING)" (checkedChange)="toggleFeeling(NO_FEELING)" />
            <et-label>Weiß ich nicht, empfiehl mir was</et-label>
          </et-choice-field>
        </et-figma-section>
        <et-figma-section heading="Empfehlung">
          <span class="text-sm font-semibold text-et-tone-brand-text">{{ recommended().name }}</span>
          <span class="text-sm">{{ recommended().why }}</span>
        </et-figma-section>
      }
      @default {
        <et-figma-section heading="Empfehlung">
          <span class="text-sm font-semibold text-et-tone-brand-text">{{ recommended().name }}</span>
          <span class="text-sm">{{ recommended().why }}</span>
        </et-figma-section>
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
    CHECKBOX_IMPORTS,
    CHOICE_FIELD_IMPORTS,
    INPUT_IMPORTS,
    RADIO_GROUP_IMPORTS,
    FigmaSectionComponent,
  ],
  host: { class: 'flex flex-col' },
})
export class GuidePanelComponent {
  public step = input.required<GuideStep>();
  public recommended = input.required<Mood>();
  public audiences = model<string[]>([]);
  public feelings = model<string[]>([]);
  public next = output();

  protected readonly CASES = START_CASES;
  protected readonly AUDIENCES = AUDIENCES;
  protected readonly MOODS = MOODS;
  protected readonly NO_FEELING = NO_FEELING;
  protected readonly START_WHY = START_WHY;

  protected idea = signal(SAMPLE_BRAND.idea);
  protected startCase = signal<unknown>('nichts');

  protected nextLabel = computed(() => GUIDE_STEPS.find((candidate) => candidate.id === this.step())?.next ?? '');

  protected toggleAudience(id: string) {
    this.audiences.update((current) => toggled(current, { id, none: NO_AUDIENCE }));
  }

  protected toggleFeeling(id: string) {
    this.feelings.update((current) => toggled(current, { id, none: NO_FEELING }));
  }
}

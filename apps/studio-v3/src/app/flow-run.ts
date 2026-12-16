import { computed, signal } from '@angular/core';
import { FlowId, flowOf, FlowStep, roundsOf } from './frames.data';

const NO_STEP: FlowStep = { id: 'none', title: '', question: '', options: [] };

export class FlowRun {
  public flowId = signal<FlowId>('start');
  public stepIndex = signal(0);
  public picks = signal<Record<string, string>>({});

  public flow = computed(() => flowOf(this.flowId()));
  public step = computed(() => this.flow().steps[this.stepIndex()] ?? NO_STEP);
  public rounds = computed(() => roundsOf(this.step()));
  public isLast = computed(() => this.stepIndex() === this.flow().steps.length - 1);
  public pick = computed(() => this.picks()[this.pickKey(this.stepIndex())]);

  public open(id: FlowId) {
    this.flowId.set(id);
    this.stepIndex.set(0);
  }

  public choose(option: string) {
    this.picks.update((picks) => ({ ...picks, [this.pickKey(this.stepIndex())]: option }));
  }

  public next() {
    this.stepIndex.update((index) => Math.min(index + 1, this.flow().steps.length - 1));
  }

  public back() {
    this.stepIndex.update((index) => Math.max(index - 1, 0));
  }

  public stateOf(index: number) {
    if (index === this.stepIndex()) return 'current';

    return index < this.stepIndex() ? 'complete' : 'upcoming';
  }

  public pickOf(index: number) {
    return this.picks()[this.pickKey(index)];
  }

  private pickKey(index: number) {
    return `${this.flowId()}/${index}`;
  }
}

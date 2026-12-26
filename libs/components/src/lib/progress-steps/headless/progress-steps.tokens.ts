import { ElementRef, InjectionToken, Signal } from '@angular/core';

export type ProgressStepsRegistryStep = {
  isInteractive: boolean;
  elementRef: ElementRef<HTMLElement>;
};

export type ProgressStepsRegistry = {
  hasInteractiveSteps: Signal<boolean>;
  registerStep(step: ProgressStepsRegistryStep): void;
  unregisterStep(step: ProgressStepsRegistryStep): void;
};

export const PROGRESS_STEPS_REGISTRY_TOKEN = new InjectionToken<ProgressStepsRegistry>('PROGRESS_STEPS_REGISTRY_TOKEN');

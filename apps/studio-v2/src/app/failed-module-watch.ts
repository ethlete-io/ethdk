import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { missingModulesAfter, ResourceResult } from './failed-modules.mjs';

/** The design modules the browser got a 404 for, from the resource timing entries. */
@Injectable({ providedIn: 'root' })
export class FailedModuleWatch {
  public missing = signal<ReadonlySet<string>>(new Set());

  constructor() {
    // eslint-disable-next-line ethlete/no-native-observers -- no Angular signal utility reports resource timing entries
    const observer = new PerformanceObserver((list) =>
      this.missing.update((missing) => missingModulesAfter(missing, list.getEntries() as unknown as ResourceResult[])),
    );

    observer.observe({ type: 'resource', buffered: true });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}

import { effect, signal, untracked } from '@angular/core';

type Reloadable = { reload(): boolean; isLoading(): boolean };

// Angular's resource reload() is a no-op while a load runs, which drops a design change seen mid-load.
export const injectReloadAfterLoad = () => {
  const waiting = signal<readonly Reloadable[]>([]);

  effect(() => {
    const settled = waiting().filter((resource) => !resource.isLoading());
    if (!settled.length) return;

    untracked(() => {
      waiting.update((resources) => resources.filter((resource) => !settled.includes(resource)));
      for (const resource of settled) resource.reload();
    });
  });

  return (resource: Reloadable | undefined) => {
    if (!resource || resource.reload() || !untracked(() => resource.isLoading())) return;

    waiting.update((resources) => (resources.includes(resource) ? resources : [...resources, resource]));
  };
};

type TabTrigger = { getAttribute(name: string): string | null; click(): void };
type TabScope = { querySelectorAll(selector: string): Iterable<TabTrigger> };

const triedTabs = new WeakMap<object, WeakSet<object>>();

/**
 * Selects the next tab of `scope` that this scope has not tried yet and reports whether it did; a tab group renders
 * only its selected panel, so a part in another tab shows up after its tab is selected.
 */
export const revealNextTab = (scope: TabScope) => {
  const tried = triedTabs.get(scope) ?? new WeakSet<object>();
  triedTabs.set(scope, tried);

  for (const trigger of scope.querySelectorAll('[role="tab"]')) {
    if (trigger.getAttribute('aria-selected') === 'true') tried.add(trigger);
  }

  for (const trigger of scope.querySelectorAll('[role="tab"]')) {
    if (tried.has(trigger) || trigger.getAttribute('aria-disabled') === 'true') continue;

    tried.add(trigger);
    trigger.click();

    return true;
  }

  return false;
};

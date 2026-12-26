import { DestroyRef, Signal, WritableSignal, computed, effect, inject, signal, untracked } from '@angular/core';

export type SelectionStateItem<TValue = unknown> = {
  value: Signal<TValue>;
  checked: WritableSignal<boolean>;
  disabled: Signal<boolean>;
};

export type SelectionStateConfig<TValue = unknown, TItem = SelectionStateItem<TValue>> = {
  value: WritableSignal<TValue | TValue[] | null>;
  multiple: Signal<boolean>;
  disabled: Signal<boolean>;
  /**
   * When `true`, unregistering a *checked* item recomputes `value` from the remaining checked
   * items, so destroying a selected option (e.g. `@for` churn) doesn't strand its value in the
   * model. Off by default - the select family keeps values whose option isn't currently rendered
   * (async/filtered lists), so it must not prune. Selection-list groups render every option by
   * default, so a removed option is genuinely gone and opts in.
   */
  pruneValueOnUnregister?: boolean;
  /**
   * While `true`, values without a registered item survive: pruning pauses, and `select` /
   * `toggleAll` edit the multi value in place instead of rebuilding it from the checked items.
   */
  keepUnrenderedValues?: Signal<boolean>;
  /**
   * Mixed (bulk-edit) view state. While `true`, the value↔items sync masks every item to
   * unchecked - the raw `value` stays untouched but nothing reports as checked. The first
   * user commit (`select` / `toggleAll`) REPLACES the value (single → that value, multiple →
   * a fresh array; never a toggle against the hidden raw value) and resolves the flag to
   * `false`. External `value` writes never resolve it. Omit for controls without a mixed
   * state - the select family masks pull-based in its own layer instead.
   */
  mixed?: WritableSignal<boolean>;
  /** Whether an item's value matches a value in `value`. Defaults to `===`. */
  compareWith?: Signal<(itemValue: TValue, value: TValue) => boolean>;
  /** Orders the items a multi value is built from. Defaults to registration order. */
  orderItems?: (items: TItem[]) => TItem[];
};

export type SelectionState<TValue = unknown, TItem extends SelectionStateItem<TValue> = SelectionStateItem<TValue>> = {
  items: Signal<TItem[]>;
  allSelected: Signal<boolean>;
  someSelected: Signal<boolean>;
  /** How many registered items are checked, disabled ones included. */
  selectedCount: Signal<number>;
  registerItem: (item: TItem) => void;
  unregisterItem: (item: TItem) => void;
  select: (item: TItem) => void;
  toggleAll: () => void;
};

/**
 * Item registry + value↔items sync shared by every selection-shaped control
 * (selection list groups, the select family). Must be created in an injection
 * context - it installs the effect that pushes value changes into the items.
 */
export const createSelectionState = <
  TValue = unknown,
  TItem extends SelectionStateItem<TValue> = SelectionStateItem<TValue>,
>(
  config: SelectionStateConfig<TValue, TItem>,
): SelectionState<TValue, TItem> => {
  const items = signal<TItem[]>([]);

  // when the whole owner (list, form) tears down, every item unregisters in a cascade - pruning
  // then would clobber the form value to empty. This flag flips synchronously during teardown, and
  // the prune below runs in a microtask, so a genuine teardown is always seen as destroyed by then
  // (order-independent of whether parent or child destroy hooks fire first).
  let destroyed = false;

  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
  });

  // must match the set `toggleAll` mutates (enabled items), or select-all can stick on "mixed";
  // with every item disabled it falls back to all items
  const togglableItems = computed(() => {
    const all = items();
    const enabled = all.filter((item) => !item.disabled());

    return enabled.length ? enabled : all;
  });

  const allSelected = computed(() => {
    const list = togglableItems();

    if (list.length === 0) {
      return false;
    }

    return list.every((item) => item.checked());
  });

  const someSelected = computed(() => {
    const list = togglableItems();

    if (list.length === 0) {
      return false;
    }

    const checkedCount = list.filter((item) => item.checked()).length;

    return checkedCount > 0 && checkedCount < list.length;
  });

  const selectedCount = computed(() => items().filter((item) => item.checked()).length);

  effect(() => {
    const currentValue = config.value();
    const currentItems = items();
    // tracked: entering/leaving mixed must re-run the sync (masking on, or restoring the
    // checked states the raw value implies once mixed resolves)
    const isMixed = config.mixed?.() ?? false;
    const compareWith = config.compareWith?.() ?? null;

    if (currentItems.length === 0) {
      return;
    }

    // item values read tracked: an item's value signal may resolve late (projected options
    // bind their inputs only once rendered) - the sync must re-run when it does, or items
    // registered before their bindings executed stay unchecked forever
    const syncEntries = currentItems.map((item) => ({ item, itemValue: item.value() }));

    untracked(() => {
      if (isMixed) {
        for (const { item } of syncEntries) {
          item.checked.set(false);
        }

        return;
      }

      if (config.multiple()) {
        const valueArray = Array.isArray(currentValue) ? currentValue : [];

        for (const { item, itemValue } of syncEntries) {
          item.checked.set(
            compareWith
              ? valueArray.some((candidate) => compareWith(itemValue, candidate))
              : valueArray.includes(itemValue),
          );
        }
      } else {
        for (const { item, itemValue } of syncEntries) {
          item.checked.set(compareWith ? compareWith(itemValue, currentValue as TValue) : itemValue === currentValue);
        }
      }
    });
  });

  const checkedValues = () => {
    const all = items();

    return (config.orderItems ? config.orderItems(all) : all).filter((i) => i.checked()).map((i) => i.value());
  };

  const multiValueAfterToggle = (toggled: TItem[]) => {
    if (!config.keepUnrenderedValues?.()) {
      return checkedValues();
    }

    const currentValue = config.value();
    const current = Array.isArray(currentValue) ? currentValue : [];
    const compareWith = config.compareWith?.() ?? ((a: TValue, b: TValue) => a === b);
    const unchecked = toggled.filter((i) => !i.checked());
    const added = toggled.filter((i) => i.checked() && !current.some((value) => compareWith(i.value(), value)));

    return [
      ...current.filter((value) => !unchecked.some((i) => compareWith(i.value(), value))),
      ...(config.orderItems ? config.orderItems(added) : added).map((i) => i.value()),
    ];
  };

  const registerItem = (item: TItem) => {
    items.update((list) => [...list, item]);
  };

  const unregisterItem = (item: TItem) => {
    const wasChecked = item.checked();

    items.update((list) => list.filter((i) => i !== item));

    if (!config.pruneValueOnUnregister || config.keepUnrenderedValues?.() || !wasChecked) {
      return;
    }

    // defer to a microtask so a full teardown (which unregisters every item) is skipped via the
    // `destroyed` guard, while a single-option removal (@for churn, owner still alive) reconciles.
    // While mixed the raw value is a preserved snapshot the (masked) items don't reflect -
    // recomputing from checked states would clobber it, so pruning pauses.
    queueMicrotask(() => {
      if (destroyed || config.mixed?.()) {
        return;
      }

      if (config.multiple()) {
        config.value.set(checkedValues());
      } else {
        config.value.set(
          items()
            .find((i) => i.checked())
            ?.value() ?? null,
        );
      }
    });
  };

  const select = (item: TItem) => {
    if (config.disabled() || item.disabled()) {
      return;
    }

    if (config.mixed?.()) {
      for (const i of items()) {
        i.checked.set(i === item);
      }

      config.value.set(config.multiple() ? [item.value()] : item.value());
      config.mixed.set(false);

      return;
    }

    if (config.multiple()) {
      item.checked.update((v) => !v);
      config.value.set(multiValueAfterToggle([item]));
    } else {
      for (const i of items()) {
        i.checked.set(i === item);
      }

      config.value.set(item.value());
    }
  };

  const toggleAll = () => {
    if (config.disabled()) {
      return;
    }

    if (config.mixed?.()) {
      for (const item of items()) {
        item.checked.set(!item.disabled());
      }

      config.value.set(checkedValues());
      config.mixed.set(false);

      return;
    }

    const shouldCheck = !allSelected();

    const enabledItems = items().filter((item) => !item.disabled());

    for (const item of enabledItems) {
      item.checked.set(shouldCheck);
    }

    config.value.set(multiValueAfterToggle(enabledItems));
  };

  return {
    items: items.asReadonly(),
    allSelected,
    someSelected,
    selectedCount,
    registerItem,
    unregisterItem,
    select,
    toggleAll,
  };
};

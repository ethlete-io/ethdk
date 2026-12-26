import {
  DOCUMENT,
  DestroyRef,
  Directive,
  Signal,
  WritableSignal,
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  inputBinding,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, outputFromObservable } from '@angular/core/rxjs-interop';
import { FormValueControl, ValidationError } from '@angular/forms/signals';
import {
  RuntimeError,
  createComponentId,
  enableAnchoredOverlayPositionExtras,
  injectHostElement,
  injectStyleManager,
  nextFrame,
  signalDeferredLoading,
} from '@ethlete/core';
import { EMPTY, fromEvent, switchMap, tap } from 'rxjs';
import { sortByDomOrder } from '../../../internals/dom-order';
import { createTypeahead } from '../../../internals/typeahead';
import { createVirtualWindow } from '../../../internals/virtual-window';
import { mountFloatingPanelStyles } from '../../../overlay/floating-panel-styles.component';
import { anchoredOverlayStrategy } from '../../../overlay/strategies';
import {
  AnchoredPanelOverlayRef,
  createAnchoredPanelController,
  FORM_FIELD_CONTROL_TYPES,
  FORM_FIELD_TOKEN,
  FormFieldControl,
  hitsInteractiveElement,
} from '../../form-field/headless';
import { createSelectionState } from '../../selection-list/headless/internals/selection-state';
import { warnOnValueShapeMismatch } from '../../../internals/value-shape';
import { SELECT_ERROR_CODES } from '../select-errors';
import { SelectListboxDirective } from './select-listbox.directive';
import { SelectOptionTemplateDirective } from './select-option-template.directive';
import { SelectSearchDirective } from './select-search.directive';
import { SelectExtrasStylesComponent } from '../select-extras-styles.component';
import { SelectEmptyDirective, SelectErrorDirective, SelectLoadingDirective } from './select-state-templates.directive';
import { SelectSurfaceContext, SelectSurfaceDirective } from './select-surface.directive';
import { SelectTriggerDirective } from './select-trigger.directive';
import { SelectValueDirective } from './select-value.directive';
import { SelectViewportDirective } from './select-viewport.directive';
import {
  SelectCompareWith,
  SelectDisplayWith,
  SelectItem,
  SelectOptionData,
  SelectSelectedEntry,
  SelectValueKey,
} from './select.tokens';
import { injectFormFieldLabels } from '../../../forms/form-field/form-field-labels';
import { mountTextFieldShellStyles } from '../../form-field/form-field-text-shell-styles.component';
import { controlTouches } from '../../../internals/touch-output';
import { FieldStateControlDirective } from '../../form-field/headless/field-state-control.directive';

export const SELECT_FILTER_MODES = {
  /** The select never filters - a search input is purely informational for the consumer. */
  NONE: 'none',
  /** Non-matching registered options are hidden while a search query is set (client-side data). */
  INTERNAL: 'internal',
  /** The consumer reacts to `queryChange` (drives an `@for` / a query); the select hides nothing. */
  EXTERNAL: 'external',
} as const;

export type SelectFilterMode = (typeof SELECT_FILTER_MODES)[keyof typeof SELECT_FILTER_MODES];

const VIRTUALIZATION_MIN_ITEMS = 40;

type SelectDataItemEntry = {
  item: SelectItem;
  value: WritableSignal<unknown>;
  label: WritableSignal<string>;
  disabledInput: WritableSignal<boolean>;
  element: WritableSignal<HTMLElement | null>;
  data: WritableSignal<SelectOptionData>;
};

/**
 * The async option state a source (e.g. the bundle from `selectOptionsFromQuery`) pushes into a
 * select via `[etSelectOptions]`. While one is set it overrides the `loading`/`error`/`hasMoreItems`
 * inputs and forces `filterMode` to `external`.
 */
export type SelectAsyncOptions = {
  loading: Signal<boolean>;
  error: Signal<string | null>;
  hasMore: Signal<boolean>;
  /** @internal */
  query?: Signal<string>;
  /** @internal */
  queryPending?: Signal<boolean>;
};

const referenceEquality: SelectCompareWith = (a, b) => a === b;

const defaultNormalizeValue = (raw: string) => {
  const trimmed = raw.trim();

  return trimmed.length ? trimmed : null;
};

/**
 * Headless select form control: single or multiple `value`, open state, typeahead and keyboard
 * model, without styling.
 */
@Directive({
  selector: '[etSelect]',
  exportAs: 'etSelect',
  host: {
    '[attr.data-select-open]': 'open() || null',
    '[attr.data-mixed]': 'mixed() || null',
    '[attr.aria-label]': 'null',
    '[attr.aria-labelledby]': 'null',
  },
})
export class SelectDirective<TValue = unknown>
  extends FieldStateControlDirective
  implements FormValueControl<TValue>, FormFieldControl
{
  private formFieldLabels = injectFormFieldLabels();

  private formField = inject(FORM_FIELD_TOKEN, { optional: true });
  private destroyRef = inject(DestroyRef);
  private document = inject(DOCUMENT);
  private hostElement = injectHostElement();

  /**
   * The selected value: a single value or `null`, or an array with `multiple`. Two-way bindable; its type
   * follows the bound signal or field, so `signal<string | null>` and `signal<string[]>` both bind as-is.
   */
  public value = model<TValue>(null as TValue);
  /** View state for a field whose source values disagree. The raw form value stays untouched. */
  public mixed = model(false);
  public touched = model(false);
  public open = model(false);
  public multiple = input(false, { transform: booleanAttribute });
  public disabled = input(false, { transform: booleanAttribute });
  public readonly = input(false, { transform: booleanAttribute });
  public invalid = input(false, { transform: booleanAttribute });
  public errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  public required = input(false, { transform: booleanAttribute });
  public name = input('');
  public placeholder = input('');
  /** Trigger text shown while `mixed` is set. */
  public mixedLabel = input<string | null>(null);
  /**
   * The maximum number of values of a multi select, bound by signal forms from the schema's
   * `maxLength()` and shown by `<et-counter />`. Display only: use `maxSelection` to refuse picks.
   */
  public maxLength = input<number | undefined>(undefined);
  /** True while an async validator runs on the bound field (bound by signal forms); the field shows it as busy. */
  public pending = input(false, { transform: booleanAttribute });

  /**
   * Data-driven options: the select owns the option rows instead of the consumer projecting
   * `et-select-option`s. Values must be unique.
   */
  public options = input<readonly SelectOptionData[] | null>(null);

  /**
   * Decides whether an option's value and a value in the model are the same choice - set it when
   * values are objects that are not the same instance (e.g. `(a, b) => a.id === b.id`). Only
   * called with two non-null values; identical values always match. Defaults to `===`.
   */
  public compareWith = input<SelectCompareWith<never>>(referenceEquality);

  /**
   * Derives a value's stable identity (e.g. `(team) => team.id`): two non-null values with the
   * same key are the same choice. Takes precedence over `compareWith` and keeps syncing large
   * data-driven `options` lists linear.
   */
  public valueKey = input<SelectValueKey<never> | null>(null);

  /**
   * Labels a value no loaded option carries (e.g. a stored id whose option is on a page not yet
   * fetched): the trigger text in single mode, the chip label in multi mode.
   */
  public displayWith = input<SelectDisplayWith<never> | null>(null);

  public filterModeInput = input<SelectFilterMode>(SELECT_FILTER_MODES.INTERNAL, { alias: 'filterMode' });
  /** Enter with a search query that matches no option commits the raw query string as the value. */
  public allowCustomValues = input(false, { transform: booleanAttribute });
  /**
   * What commits the pending search query as a custom value: multi-character entries are key
   * names (`'Tab'`), single characters commit as soon as they are typed and split pasted text in
   * multi mode. Enter always commits. Only with `allowCustomValues`.
   */
  public separators = input<string[]>([]);
  /** Maps raw text to the stored custom value - return `null` to reject. Defaults to trimming. */
  public normalizeValue = input<(raw: string) => string | null>(defaultNormalizeValue);
  /**
   * Commits a pending search query as a custom value when the panel closes (Tab, outside
   * click) instead of discarding it. An Escape close never commits - it clears the query first.
   */
  public commitCustomValueOnClose = input(false, { transform: booleanAttribute });
  /** Maximum number of selected values (multi select) - further adds are ignored. */
  public maxSelection = input<number | undefined>(undefined);
  /** Renders an "Add new" row in `et-select`'s panel - clicking it emits `addNew`. */
  public allowAddNew = input(false, { transform: booleanAttribute });
  /** Async option state - rendered by `et-select` as a loading row inside the panel. */
  public loadingInput = input(false, { alias: 'loading', transform: booleanAttribute });
  /**
   * Async option state - rendered by `et-select` as an error row inside the panel when the options
   * fail to load. Validation messages come from `errors`, not from here.
   */
  public loadErrorInput = input<string | null>(null, { alias: 'loadError' });
  /** Async option state - `et-select` renders a load-more control emitting `loadMore`. */
  public hasMoreItemsInput = input(false, { alias: 'hasMoreItems', transform: booleanAttribute });
  /** Whether the panel mirrors the anchor's width. Off for compact triggers (e.g. a country picker). */
  public mirrorPanelWidth = input(true, { transform: booleanAttribute });
  /**
   * Fire-and-forget picker mode: committing an option emits `pickOption` without ever writing
   * `value`, so the field never displays a value of its own (no chips, no label, no clear) and can
   * feed an external list without the set-then-clear dance. Bind `value` to that list to check the
   * picked options in the panel.
   */
  public pickOnly = input(false, { transform: booleanAttribute });
  /**
   * Renders a tri-state "Select all" row above the options of a multi select. It adds or removes
   * every visible, enabled option and leaves disabled options and values without a visible option
   * as they are. Ignored for single and `pickOnly` selects.
   */
  public selectAll = input(false, { transform: booleanAttribute });
  public touch = outputFromObservable(controlTouches(this.touched));

  public queryChange = output<string>();
  public loadMore = output<void>();
  /** The user picked the "Add new" row (`allowAddNew`). Emits the current search query for prefilling. */
  public addNew = output<string>();
  /**
   * A single select - or a `pickOnly` multi select - committed an option, carrying the picked
   * value. In `pickOnly` mode this is the only pick signal and `value` is never mutated;
   * otherwise it fires alongside the normal value selection.
   */
  public pickOption = output<unknown>();
  public afterOpen = output<void>();
  public afterClose = output<void>();

  private valuesMatch = computed<SelectCompareWith>(() => {
    const valueKey = this.valueKey() as SelectValueKey | null;
    const compareWith: SelectCompareWith = valueKey
      ? (a, b) => valueKey(a) === valueKey(b)
      : (this.compareWith() as SelectCompareWith);

    return (a, b) => a === b || (a !== null && a !== undefined && b !== null && b !== undefined && compareWith(a, b));
  });

  private valueIdentity = computed<(value: unknown) => unknown>(() => {
    const valueKey = this.valueKey() as SelectValueKey | null;

    return valueKey ? (value) => (value === null || value === undefined ? value : valueKey(value)) : (value) => value;
  });

  /** The string in effect: this instance's `mixedLabel`, else `FORM_FIELD_LABELS`. */
  public resolvedMixedLabel = computed(() => this.mixedLabel() ?? this.formFieldLabels().mixed);

  /**
   * An async option source pushed in by `[etSelectOptions]` (from `selectOptionsFromQuery` /
   * `selectOptionsFromV2Query`). `null` when the select is wired manually.
   * @internal
   */
  public asyncOptionsSource = signal<Signal<SelectAsyncOptions> | null>(null);

  /** @internal */
  public asyncOptions = computed(() => this.asyncOptionsSource()?.() ?? null);

  /** How a search query filters. Forced to `external` while an `[etSelectOptions]` source is set. */
  public filterMode = computed<SelectFilterMode>(() =>
    this.asyncOptions() ? SELECT_FILTER_MODES.EXTERNAL : this.filterModeInput(),
  );
  /** Async option state - rendered by `et-select` as a loading row. From `[etSelectOptions]` if set. */
  public loading = computed(() => this.asyncOptions()?.loading() ?? this.loadingInput());

  /**
   * `loading()`, held back so a request that resolves quickly never flashes an indicator. Drive what
   * the reader *sees* off this - the spinner, the busy bar - and geometry off `loading()`, so the
   * panel takes its final height from the first frame instead of growing into it.
   */
  public showLoadingIndicator = signalDeferredLoading(this.loading);
  /** Async option state - rendered by `et-select` as an error row. From `[etSelectOptions]` if set. */
  public error = computed(() => this.asyncOptions()?.error() ?? this.loadErrorInput());
  /** Async option state - drives the load-more control. From `[etSelectOptions]` if set. */
  public hasMoreItems = computed(() => this.asyncOptions()?.hasMore() ?? this.hasMoreItemsInput());

  public shouldDisplayError = computed(() => this.touched() && this.invalid());

  private effectiveValues = computed<readonly unknown[]>(() => {
    if (this.mixed() || this.pickOnly()) {
      return [];
    }

    const value = this.value();

    return Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];
  });

  public hasSelectedValue = computed(() => this.mixed() || this.effectiveValues().length > 0);

  public describedBy = signal<string | null>(null);

  public controlType = signal(FORM_FIELD_CONTROL_TYPES.SELECT);

  /** @internal */
  public triggerFocused = signal(false);
  public focused = computed(() => this.triggerFocused() || this.open());

  /** @internal */
  public expanded = computed(() => this.open());
  /** @internal */
  public registeredTrigger = signal<SelectTriggerDirective | null>(null);

  /** @internal */
  public registeredSurface = signal<SelectSurfaceDirective | null>(null);

  /** @internal */
  public registeredListbox = signal<SelectListboxDirective | null>(null);
  /** @internal */
  public registeredValueTemplate = signal<SelectValueDirective | null>(null);
  /** @internal */
  public registeredSearch = signal<SelectSearchDirective | null>(null);
  /** @internal */
  public mixedLabelId = signal<string | null>(null);
  /** @internal */
  public registeredLoadingTemplate = signal<SelectLoadingDirective | null>(null);
  /** @internal */
  public registeredErrorTemplate = signal<SelectErrorDirective | null>(null);
  /** @internal */
  public registeredEmptyTemplate = signal<SelectEmptyDirective | null>(null);
  /** @internal */
  public registeredOptionTemplate = signal<SelectOptionTemplateDirective | null>(null);
  /** @internal The scrollable viewport that data-driven rendering windows against. */
  public registeredViewport = signal<SelectViewportDirective | null>(null);
  /** @internal The option that holds virtual focus while the listbox is open. */
  public activeItem = signal<SelectItem | null>(null);
  /** @internal How the current active item was set. */
  public activeItemSource = signal<'keyboard' | 'pointer'>('keyboard');
  public selection = createSelectionState<unknown, SelectItem>({
    value: this.value,
    multiple: this.multiple,
    disabled: this.disabled,
    compareWith: this.valuesMatch,
  });
  public activeId = computed(() => this.activeItem()?.id() ?? null);

  public listboxId = computed(() => this.registeredListbox()?.id ?? null);

  /** @internal */
  public overlayRef = signal<AnchoredPanelOverlayRef | null>(null);
  public isMounted = computed(() => this.overlayRef() !== null);

  private panel = createAnchoredPanelController({
    canOpen: computed(() => !this.disabled()),
    open: this.open,
    overlayRef: this.overlayRef,
    surface: this.registeredSurface,
    anchor: () => this.resolveAnchorElement(),
    config: ({ origin }) => {
      const context: SelectSurfaceContext = {
        $implicit: this as SelectDirective,
        select: this as SelectDirective,
        close: () => this.hide(),
      };

      enableAnchoredOverlayPositionExtras();

      return {
        bindings: [
          inputBinding('template', () => this.registeredSurface()?.templateRef),
          inputBinding('context', () => context),
        ],
        mode: 'non-modal',
        hasBackdrop: false,
        autoFocus: false,
        restoreFocus: false,
        // both interactive closes are owned by the document-level listeners below: the first
        // Escape only clears a search query, and a pointerdown inside the field (e.g. the
        // inline search input) must not close - the runtime's handlers cannot know either
        closeOnEscape: false,
        closeOnOutsidePointer: false,
        origin,
        panelClass: 'et-select-overlay-pane',
        strategies: anchoredOverlayStrategy({
          containerClass: [
            'et-overlay--anchored',
            'et-overlay--select',
            'et-floating-panel',
            // when the panel does not mirror the field width the pane is content-sized, so the
            // panel needs a max-inline-size guard; when it does mirror, the pane width already
            // pins the panel to the field and any cap would make wide fields stop matching
            ...(this.mirrorPanelWidth() ? [] : ['et-overlay--select-content-width']),
          ],
          placement: 'bottom-start',
          offset: 4,
          viewportPadding: 8,
          autoResize: true,
          minAvailableSpace: 160,
          mirrorWidth: this.mirrorPanelWidth(),
        }),
      };
    },
    onMounted: (overlayRef) => {
      this.handlePanelMounted(overlayRef);
      this.afterOpen.emit();
    },
    onBeforeClosed: () => this.handlePanelBeforeClosed(),
    onAfterClosed: ({ byOutsidePointer, byFocusLeave }) => {
      // cleared after the leave animation, so the committed row keeps its highlight while it fades
      this.activeItem.set(null);
      this.afterClose.emit();

      if (byOutsidePointer || byFocusLeave) {
        this.touched.set(true);
      }

      if (!byOutsidePointer && !byFocusLeave && this.document.activeElement === this.document.body) {
        this.activate();
      }
    },
    onDocumentKeydown: (event) => this.handlePanelKeydown(event),
  });
  private dataItems = signal<SelectItem[]>([]);

  private dataItemRegistry = new Map<unknown, SelectDataItemEntry>();

  private dataItemRegistryIdentity: ((value: unknown) => unknown) | null = null;
  public sortedItems = computed(() => {
    const dataItems = this.dataItems();
    const projectedItems = this.selection.items().filter((item) => !item.data);

    // re-evaluate when the panel mounts - that's when the options gain document positions
    this.isMounted();

    if (projectedItems.some((item) => !item.element()?.isConnected)) {
      return dataItems.length ? [...dataItems, ...projectedItems] : projectedItems;
    }

    const sortedProjected = sortByDomOrder(projectedItems, (item) => item.element() as HTMLElement);

    return dataItems.length ? [...dataItems, ...sortedProjected] : sortedProjected;
  });
  private selectsNullOption = computed(
    () =>
      !this.multiple() &&
      !this.mixed() &&
      !this.pickOnly() &&
      this.value() === null &&
      this.sortedItems().some((item) => item.value() === null),
  );

  public hasValue = computed(() => this.hasSelectedValue() || this.selectsNullOption());
  /** The current search query (empty string when no search is registered). */
  public query = computed(() => this.registeredSearch()?.query() ?? '');

  /** @internal */
  public normalizedQuery = computed(() => this.query().trim().toLowerCase());

  /**
   * Whether the request in flight is the next page the reader asked for, rather than a refetch of the
   * list itself.
   */
  public loadingMore = linkedSignal<{ loading: boolean; query: string }, boolean>({
    source: () => ({ loading: this.loading(), query: this.normalizedQuery() }),
    computation: (source, previous) =>
      source.loading && source.query === previous?.source.query && (previous?.value ?? false),
  });

  private searchState = computed(() => ({
    loading: this.loading(),
    query: this.asyncOptions()?.query?.() ?? this.query(),
  }));

  private optionsQuery = linkedSignal<{ loading: boolean; query: string }, { answered: string; requested: string }>({
    source: this.searchState,
    computation: ({ loading, query }, previous) => {
      if (!previous) {
        return { answered: query, requested: query };
      }

      const { answered, requested } = previous.value;

      if (!loading) {
        return { answered: previous.source.loading ? requested : answered, requested };
      }

      return { answered, requested: previous.source.loading && !this.asyncOptions() ? requested : query };
    },
  });

  // `loading` is an input: until the consumer renders again it still describes the query before this one
  private renderedQuery = signal('');

  /** Whether an external source still searches for the typed query, so the options answer an older one. */
  private hasOutdatedOptions = computed(() => {
    if (this.filterMode() !== SELECT_FILTER_MODES.EXTERNAL) {
      return false;
    }

    const { answered } = this.optionsQuery();

    return (
      this.query() !== this.renderedQuery() ||
      !!this.asyncOptions()?.queryPending?.() ||
      (this.loading() && !this.loadingMore() && answered !== this.searchState().query)
    );
  });

  /**
   * @internal The query the panel filters by. Live while open; frozen at its last value
   * otherwise.
   */
  public panelFilterQuery = linkedSignal<{ open: boolean; query: string }, string>({
    source: () => ({ open: this.open(), query: this.normalizedQuery() }),
    computation: (source, previous) => (source.open || previous === undefined ? source.query : previous.value),
  });

  /** The options the panel currently shows - with `filterMode` `internal`, non-matching ones are excluded. */
  public visibleItems = computed(() => {
    const items = this.sortedItems();

    if (this.filterMode() !== SELECT_FILTER_MODES.INTERNAL) {
      return items;
    }

    const query = this.panelFilterQuery();

    if (!query) {
      return items;
    }

    return items.filter((item) => item.label().toLowerCase().includes(query));
  });

  public enabledItems = computed(() => this.visibleItems().filter((item) => !item.disabled()));

  /** Whether the "Select all" row renders: `selectAll` on a multi select with at least one visible option. */
  public showSelectAll = computed(
    () =>
      this.selectAll() && this.multiple() && !this.pickOnly() && this.visibleItems().some((item) => !item.custom?.()),
  );

  private selectAllTargets = computed(() => this.enabledItems().filter((item) => !item.custom?.()));

  /** How many of the options the "Select all" row acts on are selected. */
  public selectAllState = computed<'all' | 'some' | 'none'>(() => {
    const targets = this.selectAllTargets();
    const selectedCount = targets.filter((item) => this.isValueSelected(item.value())).length;

    if (selectedCount === 0) {
      return 'none';
    }

    return selectedCount === targets.length ? 'all' : 'some';
  });

  /** @internal The rendered "Select all" row, set by `etSelectAllOption`. */
  public selectAllElement = signal<HTMLElement | null>(null);

  /** @internal Holds virtual focus like an option, but is never registered with the selection. */
  public selectAllItem: SelectItem = {
    value: signal<unknown>(null).asReadonly(),
    checked: signal(false),
    disabled: computed(() => !this.selectAllTargets().length),
    element: this.selectAllElement.asReadonly(),
    id: signal(createComponentId('et-select-all-option')).asReadonly(),
    label: computed(() => this.formFieldLabels().selectAll),
  };

  private navigableItems = computed(() =>
    this.showSelectAll() && !this.selectAllItem.disabled()
      ? [this.selectAllItem, ...this.enabledItems()]
      : this.enabledItems(),
  );
  public selectedItems = computed(() => (this.mixed() ? [] : this.sortedItems().filter((item) => item.checked())));

  /** @internal The query-visible slice of data-driven options - the virtual window renders these. */
  public visibleDataItems = computed(() => this.visibleItems().filter((item) => !!item.data));

  /** @internal Whether the data-driven rows are windowed. */
  public windowsOptions = computed(() => this.visibleDataItems().length > VIRTUALIZATION_MIN_ITEMS);

  /**
   * The window over the data-driven rows: `paddingTop()`/`paddingBottom()` stand in for the
   * scroll height of everything outside `virtualizedItems()` - apply them as block paddings
   * around the rendered rows.
   */
  public virtualWindow = createVirtualWindow({
    container: computed(() =>
      this.windowsOptions() ? (this.registeredViewport()?.elementRef.nativeElement ?? null) : null,
    ),
    itemCount: computed(() => this.visibleDataItems().length),
    estimateItemHeight: 36,
    overscan: 5,
  });

  /**
   * The windowed slice of data-driven options to render - every visible one while the list is
   * short enough to render in full or no `etSelectViewport` is registered. Render with
   * `etSelectVirtualOption` rows between the `virtualWindow` block paddings.
   */
  public virtualizedItems = computed(() => {
    const items = this.visibleDataItems();
    const { start, end } = this.virtualWindow.range();

    return items.slice(start, end);
  });

  private pendingActiveScrollItem: SelectItem | null = null;
  private anchorBoxAtPointerMove: { left: number; top: number; bottom: number } | null = null;
  private openSource: 'keyboard' | 'pointer' = 'pointer';

  /** @internal */
  public characterSeparators = computed(() => this.separators().filter((separator) => separator.length === 1));
  /** @internal */
  public keySeparators = computed(() => this.separators().filter((separator) => separator.length > 1));

  /** True once `maxSelection` is reached (multi select) - further adds are ignored. */
  public isFull = computed(() => {
    const maxSelection = this.maxSelection();

    if (maxSelection === undefined || !this.multiple()) {
      return false;
    }

    if (this.mixed()) {
      return this.effectiveValues().length >= maxSelection;
    }

    const value = this.value();

    return Array.isArray(value) && value.length >= maxSelection;
  });

  /**
   * The normalized custom value the current search query would commit, or `null` when there
   * is nothing to commit: custom values are off, the query is empty/rejected, the value is
   * already selected, a visible option carries the same label, or the selection is full.
   */
  public customValueCandidate = computed(() => {
    if (!this.allowCustomValues() || this.disabled() || this.readonly() || this.isFull()) {
      return null;
    }

    const candidate = this.normalizeValue()(this.query());

    if (candidate === null) {
      return null;
    }

    if (this.includesValue(this.effectiveValues(), candidate)) {
      return null;
    }

    const loweredCandidate = candidate.toLowerCase();
    const duplicatesOption = this.visibleItems().some(
      (item) => !item.custom?.() && item.label().toLowerCase() === loweredCandidate,
    );

    return duplicatesOption ? null : candidate;
  });

  private labelCache = signal(new Map<unknown, string>());

  /**
   * One entry per selected value, resolved for display: the label comes from the live
   * option, from a previously seen option, or - for string values without any option
   * (custom values) - from the value itself. `item` is `null` when no live option
   * carries the value.
   */
  public selectedEntries = computed<SelectSelectedEntry[]>(() => {
    if (this.mixed()) {
      return [];
    }

    const values = this.selectsNullOption() ? [null] : this.effectiveValues();
    const items = this.sortedItems();
    const cache = this.labelCache();
    const valuesMatch = this.valuesMatch();
    const displayWith = this.displayWith() as SelectDisplayWith | null;

    return values.map((entryValue) => {
      const item = items.find((candidate) => valuesMatch(candidate.value(), entryValue)) ?? null;
      const label =
        item?.label() ||
        this.findCachedLabel(cache, entryValue) ||
        displayWith?.(entryValue) ||
        (typeof entryValue === 'string' && entryValue !== '' ? entryValue : null);

      return { value: entryValue, label, item };
    });
  });

  /**
   * The selected custom values of a multi select (with `allowCustomValues`), so a panel can list
   * them as checked `customValueOption` rows the user can deselect there.
   */
  public selectedCustomEntries = computed(() => {
    if (!this.allowCustomValues() || !this.multiple()) {
      return [];
    }

    return this.selectedEntries().filter(
      (entry): entry is SelectSelectedEntry & { value: string } =>
        typeof entry.value === 'string' && (!entry.item || !!entry.item.custom?.()),
    );
  });

  /**
   * The label(s) of the current value for trigger display. `null` when no label is
   * known (show the placeholder).
   */
  public displayValue = computed(() => {
    if (this.mixed()) {
      return this.resolvedMixedLabel();
    }

    const labels = this.selectedEntries()
      .map((entry) => entry.label)
      .filter((label): label is string => label !== null);

    return labels.length ? labels.join(', ') : null;
  });

  private typeahead = createTypeahead();

  constructor() {
    super();

    mountTextFieldShellStyles();
    mountFloatingPanelStyles();

    warnOnValueShapeMismatch({
      value: this.value,
      multiple: this.multiple,
      code: SELECT_ERROR_CODES.VALUE_SHAPE_MISMATCH,
      source: 'SelectDirective',
      modeInput: '`multiple`',
    });

    // unobserved, a request that starts and settles between two reads would be missed
    effect(() => void this.optionsQuery());

    afterRenderEffect(() => this.renderedQuery.set(this.query()));

    const styleManager = injectStyleManager();
    let hasMountedExtrasStyles = false;

    // every render branch of et-select's panel-extras template must be covered here, or its row
    // paints unstyled - the empty row shows for any open select whose options are all filtered away
    effect(() => {
      if (
        hasMountedExtrasStyles ||
        !(
          this.loading() ||
          this.error() !== null ||
          this.hasMoreItems() ||
          this.allowAddNew() ||
          this.asyncOptions() !== null ||
          (this.open() && !this.visibleItems().length)
        )
      ) {
        return;
      }

      hasMountedExtrasStyles = true;
      styleManager.mount(SelectExtrasStylesComponent);
    });

    this.formField?.registerControl(this);
    this.destroyRef.onDestroy(() => this.formField?.unregisterControl(this));

    effect(() => {
      const optionsData = this.options();
      const identify = this.valueIdentity();
      const scansRegistry = !this.valueKey() && this.compareWith() !== referenceEquality;
      const valuesMatch = this.valuesMatch();

      untracked(() => {
        if (this.dataItemRegistryIdentity !== identify) {
          this.rekeyDataItemRegistry(identify);
        }

        const registry = this.dataItemRegistry;
        const nextItems: SelectItem[] = [];
        const seenKeys = new Set<unknown>();
        const isDuplicate = (key: unknown, value: unknown) =>
          seenKeys.has(key) || (scansRegistry && nextItems.some((item) => valuesMatch(item.value(), value)));
        const findReusableEntry = (key: unknown, value: unknown) => {
          const exact = registry.get(key);

          if (exact || !scansRegistry) {
            return exact;
          }

          for (const [registeredValue, candidate] of registry) {
            if (!seenKeys.has(registeredValue) && valuesMatch(registeredValue, value)) {
              registry.delete(registeredValue);
              registry.set(key, candidate);

              return candidate;
            }
          }

          return undefined;
        };

        for (const data of optionsData ?? []) {
          const key = identify(data.value);

          if (isDuplicate(key, data.value)) {
            continue;
          }

          let entry = findReusableEntry(key, data.value);

          seenKeys.add(key);

          if (entry) {
            entry.value.set(data.value);
            entry.label.set(data.label);
            entry.disabledInput.set(data.disabled ?? false);
            entry.data.set(data);
          } else {
            entry = this.createDataItem(data);
            registry.set(key, entry);
            this.selection.registerItem(entry.item);
          }

          nextItems.push(entry.item);
        }

        for (const [key, entry] of registry) {
          if (!seenKeys.has(key)) {
            registry.delete(key);
            this.releaseDataItem(entry);
          }
        }

        this.dataItems.set(nextItems);
      });
    });

    effect(() => {
      const value = this.value();
      const selectedValues = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];
      const items = this.selection.items();
      const valuesMatch = this.valuesMatch();

      const liveLabels = new Map<unknown, string>();

      for (const selectedValue of selectedValues) {
        const item = items.find((candidate) => valuesMatch(candidate.value(), selectedValue));

        if (item) {
          liveLabels.set(selectedValue, item.label());
        }
      }

      untracked(() => {
        this.labelCache.update((cache) => {
          const next = new Map<unknown, string>();

          for (const selectedValue of selectedValues) {
            const label = liveLabels.get(selectedValue) ?? this.findCachedLabel(cache, selectedValue);

            if (label !== undefined) {
              next.set(selectedValue, label);
            }
          }

          return next;
        });
      });
    });

    effect(() => {
      const enabled = this.enabledItems();
      const navigable = this.navigableItems();
      const isOpen = this.open();

      untracked(() => {
        if (!isOpen) {
          return;
        }

        const active = this.activeItem();

        if (active && navigable.includes(active)) {
          return;
        }

        const next = this.reconciledActiveItem(enabled, navigable);

        if (next) {
          this.setActiveItem(next, { scroll: !active, source: this.openSource });
        } else {
          this.activeItem.set(null);
        }
      });
    });

    toObservable(computed(() => this.formField?.controlFrameElement() ?? null))
      .pipe(
        switchMap((frame) => (frame ? fromEvent<MouseEvent>(frame, 'click') : EMPTY)),
        tap((event) => this.handleFrameClick(event)),
        takeUntilDestroyed(),
      )
      .subscribe();

    toObservable(this.overlayRef)
      .pipe(
        tap(() => (this.anchorBoxAtPointerMove = null)),
        switchMap((overlayRef) => (overlayRef ? fromEvent<PointerEvent>(this.document, 'pointermove') : EMPTY)),
        tap((event) => {
          if (event.pointerType === 'mouse') {
            this.anchorBoxAtPointerMove = this.readAnchorBox();
            this.handleMousePointerMove(event);
          }
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    this.destroyRef.onDestroy(() => {
      this.typeahead.destroy();
    });

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.registeredTrigger()) {
          throw new RuntimeError(
            SELECT_ERROR_CODES.MISSING_TRIGGER,
            '[SelectDirective] Select trigger not found. Add an element with etSelectTrigger inside the [etSelect] element.',
            { element: this.hostElement },
          );
        }

        if (!this.registeredSurface()) {
          throw new RuntimeError(
            SELECT_ERROR_CODES.MISSING_SURFACE,
            '[SelectDirective] Select surface not found. Add <ng-template etSelectSurface> inside the [etSelect] element.',
            { element: this.hostElement },
          );
        }
      });
    }
  }

  /** @internal Whether a value belongs to the effective selection (always false while mixed). */
  public isValueSelected(value: unknown) {
    if (this.mixed()) {
      return false;
    }

    const current = this.value();
    const valuesMatch = this.valuesMatch();

    return Array.isArray(current)
      ? current.some((candidate) => valuesMatch(value, candidate))
      : valuesMatch(value, current);
  }

  public show() {
    if (this.disabled() || this.readonly() || this.open()) {
      return;
    }

    this.open.set(true);
  }

  public hide() {
    if (this.open()) {
      this.open.set(false);
    } else {
      this.panel.close();
    }
  }

  public toggle() {
    if (this.open()) {
      this.hide();
    } else {
      this.show();
    }
  }

  public activate() {
    this.focus({ preventScroll: true });
  }

  public focus(options?: FocusOptions) {
    if (this.disabled()) {
      return;
    }

    const search = this.registeredSearch();

    if (search) {
      search.focus(options);

      return;
    }

    this.registeredTrigger()?.elementRef.nativeElement.focus(options);
  }

  /** @internal Commits an option as the (or a) selected value. Single select closes afterwards. */
  public commitOption(item: SelectItem) {
    if (this.disabled() || this.readonly() || item.disabled()) {
      return;
    }

    if (item === this.selectAllItem) {
      this.toggleSelectAll();

      return;
    }

    if (this.mixed()) {
      if (!this.commitMixedOption(item)) {
        return;
      }

      this.registeredSearch()?.clear();

      if (!this.multiple()) {
        this.hide();
      }

      return;
    }

    if (this.multiple()) {
      if (this.pickOnly()) {
        this.pickOption.emit(item.value());
        this.registeredSearch()?.clear();

        return;
      }

      if (this.toggleMultiValue(item) === 'added') {
        this.registeredSearch()?.clear();
      }
    } else {
      this.pickSingleOption(item);
      // cleared before the close so a `commitCustomValueOnClose` close cannot re-commit
      // the leftover query over the just-picked option
      this.registeredSearch()?.clear();
      this.hide();
    }
  }

  /**
   * Selects every visible, enabled option (up to `maxSelection`), or deselects them once all are
   * selected - wired to the "Select all" row.
   */
  public toggleSelectAll() {
    if (this.disabled() || this.readonly() || !this.showSelectAll()) {
      return;
    }

    const targets = this.selectAllTargets();
    const current = this.value();
    const values = this.mixed() || !Array.isArray(current) ? [] : current;
    const valuesMatch = this.valuesMatch();
    const others = values.filter((value) => !targets.some((item) => valuesMatch(item.value(), value)));

    if (this.selectAllState() === 'all') {
      this.writeValue(others);

      return;
    }

    let room = (this.maxSelection() ?? Infinity) - values.length;
    const selected = targets.flatMap((item) => {
      const index = values.findIndex((value) => valuesMatch(value, item.value()));

      if (index !== -1) {
        return [values[index]];
      }

      return room-- > 0 ? [item.value()] : [];
    });

    this.writeValue([...others, ...selected]);
    this.mixed.set(false);
  }

  /** Emits `loadMore` - wired to the panel's load-more control. */
  public requestLoadMore() {
    if (this.loading()) {
      return;
    }

    // marked before the emit: the consumer may turn `loading` on synchronously from the handler,
    // and the flag has to be set by the time that lands or the panel reports the wrong wait
    this.loadingMore.set(true);
    this.loadMore.emit();
  }

  /**
   * Emits `addNew` with the current search query and closes the panel - wired to
   * the panel's "Add new" row (`allowAddNew`). The consumer reacts by e.g. opening a
   * creation dialog and, once the new option exists, setting it as the value.
   */
  public requestAddNew() {
    if (this.disabled() || this.readonly()) {
      return;
    }

    this.addNew.emit(this.query().trim());
    this.registeredSearch()?.clear();
    this.hide();
  }

  /** Deselects a selected option (multi select) - e.g. from a chip's remove button. */
  public deselectOption(item: SelectItem) {
    if (item.disabled() || !item.checked()) {
      return;
    }

    this.deselectValue(item.value());
  }

  /** Clears the entire selection and any search query - wired to `et-select`'s clear button. */
  public clearValue() {
    if (this.disabled() || this.readonly()) {
      return;
    }

    this.writeValue(this.multiple() ? [] : null);
    this.mixed.set(false);

    const search = this.registeredSearch();

    if (search && this.query()) {
      search.clear();
    }
  }

  /** Deselects by value - covers selected values without a live option (e.g. custom values). */
  public deselectValue(value: unknown) {
    if (this.disabled() || this.readonly()) {
      return;
    }

    if (this.mixed()) {
      return;
    }

    const valuesMatch = this.valuesMatch();
    const entry = this.selectedEntries().find((candidate) => valuesMatch(candidate.value, value));

    if (entry?.item && entry.item.disabled()) {
      return;
    }

    if (this.multiple()) {
      const current = this.value();
      const values = Array.isArray(current) ? current : [];

      this.writeValue(values.filter((candidate) => !valuesMatch(candidate, value)));
    } else {
      this.writeValue(null);
    }
  }

  /**
   * @internal Whether a mouse click on a row must be ignored: the pointer has not moved since the
   * panel last moved, so the row may have slid under a resting pointer.
   */
  public isStalePointerClick(event: MouseEvent) {
    if (!this.isMounted() || !(event instanceof PointerEvent) || event.pointerType !== 'mouse') {
      return false;
    }

    const recorded = this.anchorBoxAtPointerMove;
    const current = this.readAnchorBox();

    return (
      !recorded ||
      !current ||
      recorded.left !== current.left ||
      recorded.top !== current.top ||
      recorded.bottom !== current.bottom
    );
  }

  /** @internal */
  public setActiveItem(item: SelectItem, options?: { scroll?: boolean; source?: 'keyboard' | 'pointer' }) {
    this.activeItem.set(item);
    this.activeItemSource.set(options?.source ?? 'keyboard');
    this.pendingActiveScrollItem = null;

    if (options?.scroll === false) {
      return;
    }

    const element = item.element();

    if (element) {
      element.scrollIntoView?.({ block: 'nearest' });

      return;
    }

    const index = this.visibleDataItems().indexOf(item);

    if (index !== -1) {
      this.pendingActiveScrollItem = item;
      this.virtualWindow.scrollToIndex(index);
    }
  }

  /** @internal A rendered virtual row attaches its element to its item while it is windowed in. */
  public attachVirtualOptionElement(item: SelectItem, element: HTMLElement) {
    const entry = this.dataItemRegistry.get(this.valueIdentity()(item.value()));

    if (!entry || entry.item !== item) {
      return;
    }

    entry.element.set(element);
    this.virtualWindow.measureItem(element);

    if (this.pendingActiveScrollItem === item) {
      this.pendingActiveScrollItem = null;
      element.scrollIntoView?.({ block: 'nearest' });
    }
  }

  /** @internal */
  public detachVirtualOptionElement(item: SelectItem, element: HTMLElement) {
    const entry = this.dataItemRegistry.get(this.valueIdentity()(item.value()));

    if (!entry || entry.item !== item || entry.element() !== element) {
      return;
    }

    entry.element.set(null);
  }

  /** @internal Keyboard input arrives on the trigger - DOM focus never enters the listbox. */
  public handleTriggerKeydown(event: KeyboardEvent) {
    if (this.handleMultiSelectShortcut(event)) {
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (!this.open()) {
      this.handleClosedKeydown(event);

      return;
    }

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        this.moveActive(1);

        return;
      }
      case 'ArrowUp': {
        event.preventDefault();
        this.moveActive(-1);

        return;
      }
      case 'Home': {
        event.preventDefault();
        this.setActiveToEdge('first');

        return;
      }
      case 'End': {
        event.preventDefault();
        this.setActiveToEdge('last');

        return;
      }
      case ' ': {
        if (this.registeredSearch()?.isFocused()) {
          return;
        }

        event.preventDefault();

        if (this.typeahead.isRunning()) {
          const match = this.findTypeaheadMatch(event.key, this.activeItem());

          if (match) {
            this.setActiveItem(match);
          }

          return;
        }

        this.commitActiveOrClose();

        return;
      }
      case 'Enter': {
        event.preventDefault();
        this.commitActiveOrClose();

        return;
      }
      case 'Tab': {
        // a Tab out of a panel-hosted control must reach the panel controller's tab-out close,
        // which defers the close past the browser's focus move and reports it as a focus leave.
        // Closing here would tear the pane down first and hand focus back to the field.
        if (this.isEventInsideThePane(event)) {
          return;
        }

        this.panel.closeByFocusLeave();

        return;
      }
      case 'Escape': {
        // handled centrally by the document-level escape listener (clear query, then close)
        return;
      }
      default: {
        if (event.key.length !== 1 || this.registeredSearch()?.isFocused()) {
          return;
        }

        const match = this.findTypeaheadMatch(event.key, this.activeItem());

        if (match) {
          this.setActiveItem(match);
        }

        return;
      }
    }
  }

  /**
   * Commits raw text as a custom value: normalized via `normalizeValue`, appended in
   * multi mode (duplicates and adds beyond `maxSelection` are rejected), set and closed in
   * single mode. Returns whether the value was committed.
   */
  public commitCustomValue(raw: string) {
    const committed = this.applyCustomValue(raw);

    if (committed && !this.multiple()) {
      this.hide();
    }

    return committed;
  }

  private showFromKeyboard() {
    this.show();

    if (this.open()) {
      this.openSource = 'keyboard';
    }
  }

  // toggles by value arithmetic instead of the registry: `selection.select` recomputes the array
  // from registered options only, silently dropping values without a live option - custom values,
  // or options an external filter removed
  private toggleMultiValue(item: SelectItem): 'added' | 'removed' | null {
    const itemValue = item.value();
    const current = this.value();
    const values = Array.isArray(current) ? current : [];
    const adding = !this.includesValue(values, itemValue);

    if (adding && this.isFull()) {
      return null;
    }

    const valuesMatch = this.valuesMatch();

    this.writeValue(adding ? [...values, itemValue] : values.filter((candidate) => !valuesMatch(itemValue, candidate)));

    return adding ? 'added' : 'removed';
  }

  private handleMultiSelectShortcut(event: KeyboardEvent) {
    if (!this.open() || !this.multiple() || this.pickOnly() || this.disabled() || this.readonly() || event.altKey) {
      return false;
    }

    const primaryModifier = event.ctrlKey || event.metaKey;

    if (primaryModifier && !event.shiftKey && event.key.toLowerCase() === 'a') {
      if (this.query()) {
        return false;
      }

      event.preventDefault();
      this.toggleVisibleSelection();

      return true;
    }

    if (!primaryModifier && event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();

      const previous = this.activeItem();

      this.moveActive(event.key === 'ArrowDown' ? 1 : -1);

      const next = this.activeItem();

      if (next && next !== previous && next !== this.selectAllItem && !next.disabled()) {
        if (this.mixed()) {
          this.commitMixedOption(next);
        } else {
          this.toggleMultiValue(next);
        }
      }

      return true;
    }

    return false;
  }

  private toggleVisibleSelection() {
    const current = this.value();
    const values = this.mixed() || !Array.isArray(current) ? [] : current;
    const valuesMatch = this.valuesMatch();
    const isFull = this.isFull();
    const isSelected = (item: SelectItem) => values.some((value) => valuesMatch(item.value(), value));
    // an option disabled only because `maxSelection` is reached still counts as one to select
    const targets = this.visibleItems().filter(
      (item) => !item.custom?.() && (!item.disabled() || (isFull && !isSelected(item))),
    );
    const unselected = targets.filter((item) => !isSelected(item));

    if (!unselected.length) {
      const removable = targets.filter((item) => !item.disabled());

      this.writeValue(values.filter((value) => !removable.some((item) => valuesMatch(item.value(), value))));
      this.mixed.set(false);

      return;
    }

    const room = (this.maxSelection() ?? Infinity) - values.length;
    const added = unselected.filter((item) => !item.disabled()).slice(0, Math.max(room, 0));

    if (!added.length) {
      return;
    }

    this.writeValue([...values, ...added.map((item) => item.value())]);
    this.mixed.set(false);
  }

  private writeValue(value: unknown) {
    this.value.set(value as TValue);
  }

  private pickSingleOption(item: SelectItem) {
    this.pickOption.emit(item.value());

    if (!this.pickOnly()) {
      this.selection.select(item);
    }
  }

  private commitMixedOption(item: SelectItem) {
    if (this.isFull()) {
      return false;
    }

    this.writeValue(this.multiple() ? [item.value()] : item.value());
    this.mixed.set(false);

    return true;
  }

  private includesValue(values: readonly unknown[], value: unknown) {
    const valuesMatch = this.valuesMatch();

    return values.some((candidate) => valuesMatch(candidate, value));
  }

  private findCachedLabel(cache: ReadonlyMap<unknown, string>, value: unknown) {
    const exact = cache.get(value);

    if (exact !== undefined) {
      return exact;
    }

    const valuesMatch = this.valuesMatch();

    for (const [cachedValue, label] of cache) {
      if (valuesMatch(cachedValue, value)) {
        return label;
      }
    }

    return undefined;
  }

  private createDataItem(data: SelectOptionData): SelectDataItemEntry {
    const value = signal(data.value);
    const label = signal(data.label);
    const disabledInput = signal(data.disabled ?? false);
    const element = signal<HTMLElement | null>(null);
    const dataSignal = signal(data);

    const selected = computed(() => this.isValueSelected(value()));

    const item: SelectItem = {
      value: value.asReadonly(),
      checked: signal(false),
      disabled: computed(() => disabledInput() || (this.isFull() && !selected())),
      element: element.asReadonly(),
      id: signal(createComponentId('et-select-option')).asReadonly(),
      label: label.asReadonly(),
      data: dataSignal.asReadonly(),
    };

    return { item, value, label, disabledInput, element, data: dataSignal };
  }

  private rekeyDataItemRegistry(identify: (value: unknown) => unknown) {
    const rekeyed = new Map<unknown, SelectDataItemEntry>();

    for (const entry of this.dataItemRegistry.values()) {
      const key = identify(entry.value());

      if (rekeyed.has(key)) {
        this.releaseDataItem(entry);
      } else {
        rekeyed.set(key, entry);
      }
    }

    this.dataItemRegistry = rekeyed;
    this.dataItemRegistryIdentity = identify;
  }

  private releaseDataItem(entry: SelectDataItemEntry) {
    if (this.activeItem() === entry.item) {
      this.activeItem.set(null);
    }

    if (this.pendingActiveScrollItem === entry.item) {
      this.pendingActiveScrollItem = null;
    }

    this.selection.unregisterItem(entry.item);
  }

  private handleClosedKeydown(event: KeyboardEvent) {
    const searchFocused = this.registeredSearch()?.isFocused() ?? false;

    switch (event.key) {
      case 'Enter':
      case ' ': {
        if (searchFocused) {
          return;
        }

        event.preventDefault();

        if (event.key === ' ' && this.typeahead.isRunning()) {
          const match = this.findTypeaheadMatch(event.key, this.selectedItems()[0] ?? null);

          if (match) {
            this.commitOptionWhileClosed(match);
          }

          return;
        }

        this.showFromKeyboard();

        return;
      }
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        this.showFromKeyboard();

        return;
      }
      default: {
        if (event.key.length !== 1 || searchFocused || this.multiple() || this.pickOnly()) {
          return;
        }

        const match = this.findTypeaheadMatch(event.key, this.selectedItems()[0] ?? null);

        if (match) {
          event.preventDefault();
          this.commitOptionWhileClosed(match);
        }

        return;
      }
    }
  }

  private reconciledActiveItem(enabled = this.enabledItems(), navigable = this.navigableItems()) {
    const active = this.activeItem();

    if (active && navigable.includes(active)) {
      return active;
    }

    return (!active ? this.selectedItems().find((item) => enabled.includes(item)) : null) ?? enabled[0] ?? null;
  }

  // Enter can arrive before the active-item effect and the "Create …" row's bindings catch up
  // with the typed query, so both are resolved from the query here instead of the rendered rows
  private commitActiveOrClose() {
    const item = this.reconciledActiveItem();
    const isCreateRow = !!item?.custom?.() && !this.isValueSelected(item.value());

    if (item && !isCreateRow) {
      if (this.hasOutdatedOptions()) {
        return;
      }

      this.commitOption(item);

      return;
    }

    if (this.allowCustomValues() && this.commitCustomValue(this.query())) {
      return;
    }

    if (this.hasOutdatedOptions()) {
      return;
    }

    this.hide();
  }

  // must not call `hide()`: the close-time commit runs while the panel is already closing
  private applyCustomValue(raw: string) {
    if (this.disabled() || this.readonly() || this.isFull()) {
      return false;
    }

    const value = this.normalizeValue()(raw);

    if (value === null) {
      return false;
    }

    const matchingOption = this.findOptionByLabel(value);

    if (matchingOption) {
      return this.commitMatchingOption(matchingOption);
    }

    this.labelCache.update((cache) => new Map(cache).set(value, value));

    if (this.multiple()) {
      const current = this.value();
      const values = this.mixed() ? [] : Array.isArray(current) ? current : [];

      if (this.includesValue(values, value)) {
        return false;
      }

      this.writeValue([...values, value]);
      this.mixed.set(false);
      this.registeredSearch()?.clear();
    } else {
      this.writeValue(value);
      this.mixed.set(false);
    }

    return true;
  }

  private findOptionByLabel(label: string) {
    const lowered = label.toLowerCase();

    return this.visibleItems().find(
      (item) => !item.custom?.() && !item.disabled() && item.label().toLowerCase() === lowered,
    );
  }

  private commitMatchingOption(item: SelectItem) {
    if (this.mixed()) {
      const committed = this.commitMixedOption(item);

      if (committed && this.multiple()) {
        this.registeredSearch()?.clear();
      }

      return committed;
    }

    if (!this.multiple()) {
      this.pickSingleOption(item);

      return true;
    }

    const current = this.value();
    const values = Array.isArray(current) ? current : [];
    const itemValue = item.value();

    if (this.includesValue(values, itemValue)) {
      return false;
    }

    if (this.pickOnly()) {
      this.pickOption.emit(itemValue);
    } else {
      this.writeValue([...values, itemValue]);
    }

    this.registeredSearch()?.clear();

    return true;
  }

  private commitOptionWhileClosed(item: SelectItem) {
    if (this.disabled() || this.readonly() || item.disabled()) {
      return;
    }

    if (this.mixed()) {
      this.commitMixedOption(item);

      return;
    }

    if (this.selectedItems()[0] === item) {
      return;
    }

    this.pickSingleOption(item);
  }

  private findTypeaheadMatch(character: string, from: SelectItem | null) {
    const query = this.typeahead.append(character);
    const items = this.enabledItems();
    const repeated = [...query].every((char) => char === query[0]);
    const needle = repeated ? query.charAt(0) : query;
    const fromIndex = from ? items.indexOf(from) : -1;
    const startIndex = fromIndex === -1 ? 0 : fromIndex + (repeated ? 1 : 0);

    for (let offset = 0; offset < items.length; offset++) {
      const item = items[(startIndex + offset) % items.length];

      if (item?.label().toLowerCase().startsWith(needle)) {
        return item;
      }
    }

    return null;
  }

  private moveActive(delta: 1 | -1) {
    const items = this.navigableItems();

    if (!items.length) {
      return;
    }

    const current = this.activeItem();
    const index = current ? items.indexOf(current) : -1;

    if (index === -1) {
      const target = this.selectedItems().find((item) => !item.disabled()) ?? null;

      if (target) {
        this.setActiveItem(target);
      } else {
        this.setActiveToEdge(delta === 1 ? 'first' : 'last');
      }

      return;
    }

    const next = items[index + delta];

    if (next) {
      this.setActiveItem(next);
    } else if (delta === 1 && this.hasMoreItems()) {
      this.requestLoadMore();
    }
  }

  private setActiveToEdge(edge: 'first' | 'last') {
    const items = this.navigableItems();
    const target = edge === 'first' ? items[0] : items.at(-1);

    if (target) {
      this.setActiveItem(target);
    }
  }

  private isEventInsideThePane(event: Event) {
    const pane = this.overlayRef()?.elements?.paneElement;
    const target = event.target;

    return !!pane && target instanceof Node && pane.contains(target);
  }

  private readAnchorBox() {
    const box = this.resolveAnchorElement()?.getBoundingClientRect();

    return box ? { left: box.left, top: box.top, bottom: box.bottom } : null;
  }

  private resolveAnchorElement() {
    return this.formField?.controlFrameElement() ?? this.registeredTrigger()?.elementRef.nativeElement;
  }

  private handleFrameClick(event: MouseEvent) {
    const target = event.target;
    const frame = event.currentTarget;

    if (!(target instanceof HTMLElement) || !(frame instanceof HTMLElement) || this.disabled() || this.readonly()) {
      return;
    }

    if (this.registeredTrigger()?.elementRef.nativeElement.contains(target)) {
      return;
    }

    if (hitsInteractiveElement(target, frame)) {
      return;
    }

    const search = this.registeredSearch();

    if (search) {
      this.show();
      search.focus();

      return;
    }

    this.registeredTrigger()?.elementRef.nativeElement.focus({ preventScroll: true });
    this.toggle();
  }

  private handlePanelMounted(overlayRef: AnchoredPanelOverlayRef) {
    nextFrame(() => {
      if (this.overlayRef() !== overlayRef) {
        return;
      }

      const search = this.registeredSearch();

      if (search && !search.isFocused()) {
        search.focus();
      }

      search?.handleOpened();

      if (this.activeItem()) {
        return;
      }

      const target = this.selectedItems().find((item) => !item.disabled()) ?? this.enabledItems()[0] ?? null;

      if (target) {
        this.setActiveItem(target, { source: this.openSource });
      }
    });
  }

  private handleMousePointerMove(event: PointerEvent) {
    if (this.activeItemSource() !== 'keyboard' || !(event.target instanceof Node)) {
      return;
    }

    const target = event.target;
    const item = this.navigableItems().find((candidate) => candidate.element()?.contains(target));

    if (item) {
      this.setActiveItem(item, { scroll: false, source: 'pointer' });
    }
  }

  private handlePanelBeforeClosed() {
    this.pendingActiveScrollItem = null;
    this.openSource = 'pointer';

    if (this.allowCustomValues() && this.commitCustomValueOnClose()) {
      this.applyCustomValue(this.query());
    }

    // cleared at close-start, not after, so the trigger shows the value during the leave animation
    const search = this.registeredSearch();

    if (search && this.query()) {
      search.clear();
    }
  }

  // Escape is handled here instead of by the overlay runtime: with a search input the first
  // Escape only clears the query (the runtime's capture-phase handler would close before the
  // input ever saw the key).
  private handlePanelKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) {
      return;
    }

    event.preventDefault();

    const search = this.registeredSearch();

    if (search && this.query()) {
      if (this.mixed()) {
        search.restoreMixedDisplay();
      } else {
        search.clear();
      }

      return;
    }

    this.hide();
  }
}

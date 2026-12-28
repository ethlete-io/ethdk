# filter-overlay

## `button[etFilterOverlayReset]`

The reset control: puts every filter in the draft back to its default without closing the overlay, so the reader can start again without losing the panel.

## `button[etFilterOverlaySubmit]`

The submit button.

## Functions

Called in the class, imported from `@ethlete/components`.

- `injectFilterOverlay<TValue = unknown>(): FilterOverlay<TValue>` The filter overlay provided above this component, typed to your filters' **value** shape: `ts const createTeamFilters = () => defineQueryForm({ fields: TEAM_FILTER_FIELDS }); type TeamFilterValue = FilterOverlayValueOf<ReturnType<typeof createTeamFilters>>; protected filters = injectFilterOverlay<TeamFilterValue>(); `. Only in a field or the constructor.
- `resolveFilterOverlaySubmitButton(state: FilterOverlaySubmitState, labels: FilterOverlayLabels): FilterOverlaySubmitButton` The submit button, worked out from the preview. The button is deliberately the place the count appears: it is what the reader is about to press, so putting the consequence on it ("Show 42 results") lets them decide without applying first. It disables itself while a count is pending, when the count failed, and when the answer is zero - applying a filter that returns nothing is never what someone meant to do. Without a preview it simply reads "Show results".

## Types

- `FilterOverlay`: Made by `injectFilterOverlay`.
  - `draft`: `FilterOverlayDraft<TValue>`. The draft being edited - bind its `fields` to your controls.
  - `preview`: `FilterOverlayPreview | null`. The live count, if the overlay was configured with one.
  - `submitButton`: `Signal<FilterOverlaySubmitButton>`. What the submit button should say, and whether it can be pressed.
  - `labels`: `Signal<FilterOverlayLabels>`. The strings in effect, after locale and any overrides.
  - `activeFilterCount`: `Signal<number>`. How many filters the draft has set, for a badge on the overlay's own controls.
  - `hasChanges`: `Signal<boolean>`. Whether the draft differs from the filters actually applied - what "unsaved changes" means here.
  - `isPristine`: `Signal<boolean>`. Whether every field in the draft is still at its default, i.e. there is nothing for `reset()` to do.
  - `submit`: `() => void`. Write the draft back to the page's filters and close.
  - `reset`: `() => void`. Put every filter back to its default, without closing.
  - `discard`: `() => void`. Close without applying anything.
- `FilterOverlayDraft`: The draft's editing surface: a query form branch, typed by its value shape.
  - `fields`: `FieldTree<TValue>`. The bindable signal-forms field tree: `draft.fields.search`.
  - `value`: `Signal<TValue>`. The draft's committed value - debounced and reset-resolved like the page's query form.
  - `liveValue`: `Signal<TValue>`. What the draft's controls hold right now, ahead of any pending debounce.
  - `activeFilterCount`: `Signal<number>`. How many of the draft's _filters_ are set - search, sort and pagination excluded.
  - `setValue`: `(value: TValue) => void`.
  - `patchValue`: `(value: Partial<TValue>) => void`.
  - `resetFieldToDefault`: `(key: keyof TValue) => void`.
  - `resetAllFieldsToDefault`: `() => void`.
- `FilterOverlayLabels`: Every string the filter overlay's submit button can show.
  - `loading`: `string`. While a count is in flight.
  - `error`: `string`. When the count could not be established.
  - `empty`: `string`. When the draft filters would return nothing.
  - `one`: `string`. Exactly one result - worth its own string, because "Show 1 results" reads badly.
  - `many`: `(totalHits: number) => string`. A known count.
  - `more`: `(maxCountedHits: number) => string`. More results than are worth counting exactly.
  - `apply`: `string`. When the overlay has no preview, so there is no count to report.
  - `reset`: `string`. The reset control.
- `FilterOverlayPreview`: A live count of what the draft filters would return, so the submit button can say "Show 42 results" instead of "Apply" and the reader can tell before committing.
  - `loading`: `Signal<boolean>`. A count is in flight.
  - `hasError`: `Signal<boolean>`. The count could not be established.
  - `totalHits`: `Signal<number | null>`. How many results the draft would produce, or `null` while that is unknown.
- `FilterOverlaySubmitButton`: What the submit button says and whether it can be pressed. Made by `resolveFilterOverlaySubmitButton`.
  - `label`: `string`.
  - `disabled`: `boolean`.
- `FilterOverlaySubmitState`: Everything the default submit-button resolver has to go on.
  - `totalHits`: `number | null`. `null` when the overlay has no preview at all - then there is no count to wait for.
  - `loading`: `boolean`.
  - `hasError`: `boolean`.
  - `hasPreview`: `boolean`.
  - `maxCountedHits`: `number`. Counts above this are reported as "more than N", since an exact number stops being useful.

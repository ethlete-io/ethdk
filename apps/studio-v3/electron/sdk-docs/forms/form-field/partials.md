# forms/form-field/partials

## `ng-template[etControlSuffix]`

Hands a control's own in-field affordances - a clear button, a picker trigger, a reveal toggle - to the form field's suffix slot, so they share one stack with `[etInputSuffix]` and the busy spinner instead of a look-alike row of their own.

## `[etFormFieldBarrier]`

Hides the surrounding form field from a nested control composition, so a control assembled out of another control - the phone input's country `[etSelect]`, say - does not register itself as the field's control.

## `[etInputPrefix]`

Projects content before the control inside `et-form-field`, such as an icon.

## `[etInputSuffix]`

Projects content after the control inside `et-form-field`, such as a unit or button.

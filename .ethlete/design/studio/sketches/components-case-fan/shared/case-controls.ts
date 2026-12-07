import button from '@system/components/button';
import { iconButtonStyles } from '@ethlete/components/design/button';
import { checkbox, checkboxGroup, checkboxGroupStyles, checkboxStyles } from '@ethlete/components/design/checkbox';
import { control } from '@ethlete/components/design/control';
import { divider, dividerStyles } from '@ethlete/components/design/divider';
import { iconMarkup } from '@ethlete/components/design/icon';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';
import { formField, formFieldStyles } from '@ethlete/components/design/form-field';
import { select, selectStyles } from '@ethlete/components/design/select';
import { tooltip, tooltipStyles } from '@ethlete/components/design/tooltip';

type Look = {
  orientation: 'vertical' | 'horizontal';
  size: 'sm' | 'md';
  variant?: 'plain' | 'card';
};

export const controlStyles = [
  checkboxGroupStyles,
  checkboxStyles,
  dividerStyles,
  formFieldStyles,
  iconButtonStyles,
  selectStyles,
  tooltipStyles,
].join('\n');

export const selectField = (id: string, label: string, values: readonly string[], value: string) =>
  control(
    formField({
      id,
      label,
      size: 'sm',
      control: select({ options: values.map((each) => ({ value: each, label: each })), value, clearable: false }),
    }),
    'select',
  );

export const flagField = (
  id: string,
  label: string,
  flags: readonly string[],
  on: (flag: string) => boolean,
  look: Look,
) =>
  control(
    checkboxGroup({
      id,
      label,
      ...look,
      options: flags.map((flag) => ({ label: flag, checked: on(flag) })),
    }),
    'checkbox',
  );

export const rule = (orientation: 'vertical' | 'horizontal') => divider({ orientation, decorative: true });

export const flagCheck = (id: string, label: string, checked: boolean) =>
  control(checkbox({ id, label, checked, size: 'sm' }), 'checkbox');

const ARROWS = SDK_ICONS.find(({ name }) => name === 'et-arrows-left-right');

type FanDirection = 'rows' | 'columns';

const fanIcon = (direction: FanDirection) =>
  ARROWS ? iconMarkup(ARROWS, direction === 'rows' ? 'rotate-90' : undefined) : '';

export const fanButton = async (direction: FanDirection, label: string, pressed: boolean, disabled = false) =>
  (
    await button.render({
      iconOnly: true,
      icon: fanIcon(direction),
      ariaLabel: label,
      size: 'sm',
      variant: 'transparent',
      color: 'surface',
      pressed,
      disabled,
    })
  ).body;

export const groupField = (id: string, label: string, inner: string) =>
  formField({ id, label, size: 'sm', variant: 'ghost', control: inner });

export const withTip = (fan: string, text: string) =>
  `<span class="relative inline-flex" data-case-tip>${fan}<span class="absolute top-full left-1/2 z-10 mt-2 w-max -translate-x-1/2">${tooltip(
    { text, placement: 'bottom', anchor: '[data-case-tip] > button' },
  )}</span></span>`;

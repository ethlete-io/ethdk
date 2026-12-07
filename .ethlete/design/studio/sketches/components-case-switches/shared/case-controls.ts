import { checkboxGroup, checkboxGroupStyles } from '@ethlete/components/design/checkbox';
import { control } from '@ethlete/components/design/control';
import { divider, dividerStyles } from '@ethlete/components/design/divider';
import { formField, formFieldStyles } from '@ethlete/components/design/form-field';
import { radioGroup, radioGroupStyles } from '@ethlete/components/design/radio-group';
import { select, selectStyles } from '@ethlete/components/design/select';

type Look = {
  orientation: 'vertical' | 'horizontal';
  size: 'sm' | 'md';
  variant?: 'plain' | 'card';
};

export const controlStyles = [checkboxGroupStyles, dividerStyles, formFieldStyles, radioGroupStyles, selectStyles].join(
  '\n',
);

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

export const radioField = (id: string, label: string, values: readonly string[], value: string, look: Look) =>
  control(
    radioGroup({
      id,
      label,
      ...look,
      options: values.map((each) => ({ label: each, checked: each === value })),
    }),
    'radio',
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

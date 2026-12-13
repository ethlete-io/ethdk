import { definePart, drawing, html } from '@design-system';

type Props = {
  label: string;
  variant: string;
  size: string;
  pressed: boolean;
  disabled: boolean;
  loading: boolean;
  color: string;
};

export default definePart<Props>({
  note: 'Declares the real switches and impossible cases.',
  states: {
    filled: {
      label: 'Save',
      variant: 'filled',
      size: 'md',
      pressed: false,
      disabled: false,
      loading: false,
      color: 'default',
    },
  },
  switches: {
    variant: ['filled', 'outline'],
    size: ['xs', 'md'],
    pressed: [true, false],
    disabled: [true, false],
    loading: [true, false],
    color: ['default', 'error'],
  },
  impossible: [{ when: { disabled: true, loading: true }, reason: 'a disabled button cannot start the action' }],
  describe: { filled: 'The filled Save button; check its label.' },
  render: ({ label, variant, size, pressed, disabled, loading, color }) =>
    drawing({
      body: html`<button
        class="${color === 'default' ? '' : 'et-color--unregistered-' + color}"
        data-variant="${variant}"
        data-size="${size}"
        aria-pressed="${pressed}"
        ${disabled ? 'disabled' : ''}
        data-spinner="${loading}"
        data-color="${color}"
      >
        ${label}
      </button>`,
      styles: 'button { padding: 8px; }',
    }),
});

import { definePart, drawing, html } from '@design-system';

type Props = { label: string };

export default definePart<Props>({
  note: 'Plain action button.',
  states: { filled: { label: 'Save' } },
  describe: { filled: 'The filled Save button; check its label.' },
  render: ({ label }) => drawing({ body: html`<button>${label}</button>`, styles: 'button { padding: 8px; }' }),
});

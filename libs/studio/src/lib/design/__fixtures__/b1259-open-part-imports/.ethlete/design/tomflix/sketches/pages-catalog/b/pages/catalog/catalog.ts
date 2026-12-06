import { definePart, drawing, html } from '@design-system';

type Props = Record<string, never>;

export default definePart<Props>({
  note: '',
  madeBy: ['claude-opus-5-5'],
  widths: [390, 1440],
  states: { default: {} },
  describe: { default: '' },
  render: (props: Props) => drawing({ body: html`<main>catalog</main>` }),
});

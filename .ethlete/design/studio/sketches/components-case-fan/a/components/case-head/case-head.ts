import { definePart, drawing, html } from '@design-system';
import { CASE_FAN_LABELS } from '../../../../../../../../apps/ethlete-studio/src/app/i18n/case-fan-labels';
import styles from './case-head.css?inline';

type Props = { text: string; axis?: boolean };

export default definePart({
  note: 'Kopf einer aufgefächerten Achse: der Name der Achse kräftig, ein Wert leise.',
  states: {
    axis: { text: CASE_FAN_LABELS.shape, axis: true },
    value: { text: CASE_FAN_LABELS.off },
  },
  describe: {
    axis: 'Name der Achse Grundform; prüfe die kräftige Schrift.',
    value: 'Wert aus; prüfe die leise Schrift.',
  },
  render: ({ text, axis = false }: Props) =>
    drawing({
      body: html`<span
        class="text-ui-xs whitespace-nowrap ${axis ? 'font-semibold text-et-surface-text' : 'text-et-surface-text-muted'}"
        >${text}</span
      >`,
      styles,
    }),
});

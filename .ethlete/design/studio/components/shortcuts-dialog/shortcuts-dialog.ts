import { definePart, drawing, html, ng } from '@design-system';
import { dialog, dialogStyles, overlayBackdrop } from '@ethlete/components/design/dialog';
import styles from './shortcuts-dialog.css?inline';
import { SHORTCUTS_DIALOG_LABELS } from '../../../../../apps/ethlete-studio/src/app/i18n/shell-labels';

type Props = { capped?: boolean };

const GROUPS = [
  {
    label: SHORTCUTS_DIALOG_LABELS.general,
    rows: [
      { label: SHORTCUTS_DIALOG_LABELS.palette, keys: 'mod+k' },
      { label: SHORTCUTS_DIALOG_LABELS.title, keys: 'mod+/' },
    ],
  },
  {
    label: 'Canvas',
    rows: [
      { label: SHORTCUTS_DIALOG_LABELS.fitAll, keys: 'shift+1' },
      { label: SHORTCUTS_DIALOG_LABELS.fitFocused, keys: 'shift+2' },
      { label: SHORTCUTS_DIALOG_LABELS.actualSize, keys: 'shift+0' },
      { label: SHORTCUTS_DIALOG_LABELS.pan, keys: 'space' },
      { label: SHORTCUTS_DIALOG_LABELS.deselect, keys: 'esc' },
    ],
  },
];

const CLOSE_ATTRIBUTES = `aria-label="${SHORTCUTS_DIALOG_LABELS.close}" data-et-control="close" data-et-action="emit:close" data-can-animate`;

const list = () =>
  ng(
    html`<div class="flex flex-col gap-space-4 pb-space-1">
      ${GROUPS.map(
        (group) =>
          html`<section class="flex flex-col gap-space-1">
            <h3 class="m-0 text-ui-xs font-ui-strong text-et-surface-text-muted">${group.label}</h3>
            <dl class="m-0 flex flex-col">
              ${group.rows
                .map(
                  (row) =>
                    html`<div class="flex items-center justify-between gap-space-3 py-space-1 text-ui-sm">
                      <dt class="text-et-surface-text">${row.label}</dt>
                      <dd class="m-0 flex"><et-kbd keys="${row.keys}" platform="other" /></dd>
                    </div>`,
                )
                .join('')}
            </dl>
          </section>`,
      ).join('')}
    </div>`,
    { imports: ['KBD_IMPORTS'] },
  );

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/shortcuts-dialog/shortcuts-dialog.component.ts',
  note: 'Tastenkürzel aus dem Studio-Menü und mit Strg+/: ein SDK-Dialog mit Titel und Schließen-Knopf, darin die Kürzel, die Studio wirklich hat, nach Allgemein und Canvas gruppiert, jedes mit SDK-Tastenkappe. Keine Fußzeile: Esc, der Schließen-Knopf und ein Klick auf den Hintergrund schließen ihn.',
  madeBy: ['claude-opus-5-5', 'design check'],
  widths: [800],
  states: { open: {}, capped: { capped: true } },
  scrolls: ['capped'],
  describe: {
    open: 'Tastenkürzel offen über dem Hintergrund; check both groups, every label left and its key cap right-aligned.',
    capped:
      'Tastenkürzel in einem niedrigen Fenster; check that the list scrolls and its last row ends with the same inset as the top.',
  },
  controls: { close: { kind: 'button', input: ['pointer', 'keyboard'] } },
  frame: (body) => `<div class="sd-frame overflow-hidden bg-et-surface-background text-et-surface-text">${body}</div>`,
  render: async ({ capped }: Props) =>
    drawing({
      body: overlayBackdrop(
        dialog({
          id: 'shortcuts',
          title: SHORTCUTS_DIALOG_LABELS.title,
          body: await list(),
          close: CLOSE_ATTRIBUTES,
          attributes: capped ? 'data-et-surface-fill data-capped' : 'data-et-surface-fill',
        }),
      ),
      styles: [dialogStyles, styles].join('\n'),
    }),
});

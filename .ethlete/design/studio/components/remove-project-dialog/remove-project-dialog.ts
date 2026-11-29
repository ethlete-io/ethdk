import { definePart, drawing, html } from '@design-system';
import { button } from '@ethlete/components/design/button';
import { dialog, dialogStyles, overlayBackdrop } from '@ethlete/components/design/dialog';
import styles from './remove-project-dialog.css?inline';
import { REMOVE_PROJECT_DIALOG_LABELS } from '../../../../../apps/ethlete-studio/src/app/i18n/shell-labels';

type Props = { name: string };

const footerButton = (label: string, variant: 'transparent' | 'filled', control: string, action: string) =>
  button({ label, variant, size: 'sm' }).replace(
    /^<button /,
    `<button data-et-control="${control}" data-et-action="${action}" data-can-animate `,
  );

const footer = html`<div class="flex justify-end gap-space-2 px-space-3 pb-space-3">
  ${footerButton(REMOVE_PROJECT_DIALOG_LABELS.cancel, 'transparent', 'cancel', 'emit:close')}
  ${footerButton(REMOVE_PROJECT_DIALOG_LABELS.confirm, 'filled', 'confirm', 'emit:confirm')}
</div>`;

export default definePart({
  implements: 'apps/ethlete-studio/src/app/design-parts/remove-project-dialog/remove-project-dialog.component.ts',
  note: 'Projekt entfernen aus dem Studio-Menü: ein SDK-Dialog mit Titel ohne Schließen-Knopf, der Frage mit dem Projektnamen und einer Fußzeile mit Abbrechen (transparent) und Entfernen (gefüllt). Entfernen nimmt das Projekt aus der Liste, der Ordner bleibt; Abbrechen, Esc und ein Klick auf den Hintergrund schließen den Dialog, der Fokus kehrt zum Studio-Menü zurück.',
  madeBy: ['claude-opus-5-5', 'design check'],
  widths: [800],
  states: {
    open: { name: 'ethlete-sdk' },
    'long-name': { name: 'ethlete-sdk-checkout-mit-einem-sehr-langen-ordnernamen-ohne-leerzeichen-2026' },
  },
  describe: {
    open: 'Projekt entfernen offen über dem Hintergrund; check Titel, die Frage mit dem Projektnamen, Abbrechen und Entfernen rechts unten.',
    'long-name':
      'Ein langer Projektname ohne Leerzeichen; check that the question wraps inside the dialog and nothing overflows.',
  },
  controls: {
    cancel: { kind: 'button', input: ['pointer', 'keyboard'] },
    confirm: { kind: 'button', input: ['pointer', 'keyboard'] },
  },
  frame: (body) => `<div class="rp-frame overflow-hidden bg-et-surface-background text-et-surface-text">${body}</div>`,
  render: ({ name }: Props) =>
    drawing({
      body: overlayBackdrop(
        dialog({
          id: 'remove-project',
          title: REMOVE_PROJECT_DIALOG_LABELS.title,
          body: `<p class="m-0 text-ui-md wrap-anywhere text-et-surface-text">${REMOVE_PROJECT_DIALOG_LABELS.question(name)}</p>`,
          attributes: 'data-et-surface-fill',
        }).replace(/<\/et-overlay-main>/u, `${footer}</et-overlay-main>`),
      ),
      styles: [dialogStyles, styles].join('\n'),
    }),
});

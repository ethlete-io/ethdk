import { definePart, drawing } from '@design-system';
import { control } from '@ethlete/components/design/control';
import { LETTERS, LETTERS_IN_USE, pressable } from '@shared/catalog';

export const alphabetPanel = () =>
  `<nav aria-label="Zum Anfangsbuchstaben springen" class="alphabet-panel grid grid-cols-6 justify-items-center gap-y-1 @min-[720px]:grid-cols-12">${LETTERS.map(
    (letter) => {
      const used = LETTERS_IN_USE.has(letter);

      return control(
        `<button type="button" ${used ? '' : 'disabled aria-disabled="true"'} class="flex size-11 items-center justify-center rounded-full text-[15px] font-semibold ${
          used ? 'text-(--et-surface-text) hover:bg-(--et-surface-tint)/12' : 'text-(--et-surface-text-subtle)'
        }">${letter}</button>`,
        'alphabet-letter',
      );
    },
  ).join('')}</nav>`;

export const ALPHABET_PANEL_CONTROLS = {
  'alphabet-letter': pressable('button'),
};

type Props = { width: number };

export default definePart<Props>({
  note: 'The A–Z jump grid the search capsule unfolds into: 12 columns on desktop, 6 on phone; letters without titles stay visible but inert.',
  controls: ALPHABET_PANEL_CONTROLS,
  states: { desktop: { width: 728 }, phone: { width: 340 } },
  describe: {
    desktop: 'Twelve columns, the letters without a title in the catalog muted.',
    phone: 'Six columns at phone width.',
  },
  render: ({ width }) =>
    drawing({
      body: `<div class="@container p-4 text-(--et-surface-text)" style="width:${width}px">${alphabetPanel()}</div>`,
    }),
});

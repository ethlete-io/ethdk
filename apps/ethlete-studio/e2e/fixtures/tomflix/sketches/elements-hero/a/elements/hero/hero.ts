import { definePart, drawing } from '@design-system';

type Props = { width: number; height: number };

export default definePart({
  note: 'Hero a: Desktop 1440 px und Handy 390 px breit.',
  states: {
    'series-desktop': { width: 1440, height: 498 },
    'film-desktop': { width: 1440, height: 498 },
    'no-logo-desktop': { width: 1440, height: 498 },
    'series-phone': { width: 390, height: 520 },
    'film-phone': { width: 390, height: 520 },
    'no-logo-phone': { width: 390, height: 520 },
  },
  render: ({ width, height }: Props) =>
    drawing({
      body: `<section class="grid place-items-center border border-(--et-surface-text) bg-(--et-surface-background) text-(--et-surface-text)" style="width: ${width}px; height: ${height}px">${width} × ${height}</section>`,
    }),
});

import { definePart, drawing } from '@design-system';

type Props = { width: number; height: number };

export default definePart({
  note: 'Hero c: Desktop 1440 px und Handy 390 px breit.',
  states: {
    'series-desktop': { width: 1440, height: 480 },
    'film-desktop': { width: 1440, height: 480 },
    'no-logo-desktop': { width: 1440, height: 480 },
    'series-phone': { width: 390, height: 420 },
    'film-phone': { width: 390, height: 450 },
    'no-logo-phone': { width: 390, height: 447 },
  },
  render: ({ width, height }: Props) =>
    drawing({
      body: `<section class="grid place-items-center border border-(--et-surface-text) bg-(--et-surface-background) text-(--et-surface-text)" style="width: ${width}px; height: ${height}px">${width} × ${height}</section>`,
    }),
});

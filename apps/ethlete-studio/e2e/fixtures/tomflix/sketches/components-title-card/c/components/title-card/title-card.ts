import { definePart, drawing } from '@design-system';

type Props = { width: number; height: number };

export default definePart({
  note: 'Titelkarte c: Desktop und Telefon.',
  states: {
    film: { width: 194, height: 328 },
    'series-season': { width: 194, height: 328 },
    'new-episode': { width: 194, height: 328 },
    new: { width: 194, height: 328 },
    '4k': { width: 194, height: 328 },
    '3d': { width: 194, height: 328 },
    'no-poster': { width: 194, height: 328 },
    'no-logo': { width: 194, height: 328 },
    'long-title': { width: 194, height: 328 },
    phone: { width: 128, height: 217 },
    'no-poster-phone': { width: 128, height: 217 },
    'no-logo-phone': { width: 128, height: 217 },
  },
  render: ({ width, height }: Props) =>
    drawing({
      body: `<section class="grid place-items-center border border-(--et-surface-text) bg-(--et-surface-background) text-(--et-surface-text)" style="width: ${width}px; height: ${height}px">${width} × ${height}</section>`,
    }),
});

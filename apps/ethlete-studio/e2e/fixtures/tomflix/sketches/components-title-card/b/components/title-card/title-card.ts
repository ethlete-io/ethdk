import { definePart, drawing } from '@design-system';

type Props = { width: number; height: number };

export default definePart({
  note: 'Titelkarte b: Desktop und Telefon.',
  states: {
    film: { width: 344, height: 229 },
    'series-season': { width: 344, height: 229 },
    'new-episode': { width: 344, height: 229 },
    new: { width: 344, height: 229 },
    '4k': { width: 344, height: 229 },
    '3d': { width: 344, height: 229 },
    'no-poster': { width: 344, height: 229 },
    'no-logo': { width: 344, height: 229 },
    'long-title': { width: 344, height: 229 },
    phone: { width: 170, height: 122 },
    'no-poster-phone': { width: 170, height: 122 },
    'no-logo-phone': { width: 170, height: 122 },
  },
  render: ({ width, height }: Props) =>
    drawing({
      body: `<section class="grid place-items-center border border-(--et-surface-text) bg-(--et-surface-background) text-(--et-surface-text)" style="width: ${width}px; height: ${height}px">${width} × ${height}</section>`,
    }),
});

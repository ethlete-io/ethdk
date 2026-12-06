import { definePart, drawing, html } from '@design-system';
import type { Title } from '@shared/katalog';
import { POSTER_CARD_STATES, POSTER_CARD_WIDTHS, posterTitleOf, type PosterCardProps } from '@shared/poster-card';
import css from './poster-art.css?inline';

export const posterArt = (title: Title) =>
  html`<span class="tf-poster-art block aspect-2/3 overflow-hidden rounded-[8px]">
    ${
      title.poster
        ? html`<img
            class="block size-full object-cover"
            src="${title.posterSmall ?? title.poster}"
            alt=""
            data-et-carries-title
          />`
        : html`<span class="tf-poster-art-fallback flex size-full items-center justify-center p-3 text-center">
            <span class="line-clamp-4 text-[15px] leading-tight font-semibold">${title.title}</span>
          </span>`
    }
  </span>`;

export default definePart<PosterCardProps>({
  note: 'The poster of a catalog title, or its title set as type when the title has no poster.',
  styles: css,
  widths: POSTER_CARD_WIDTHS,
  states: { poster: POSTER_CARD_STATES['film-4k'], 'no-poster': POSTER_CARD_STATES['no-poster'] },
  describe: {
    poster: "Ocean's Eleven's poster at 2:3, cropped to fill.",
    'no-poster': 'Vortex has no poster: its title set in muted type on a bordered tile.',
  },
  render: (props) => drawing({ body: posterArt(posterTitleOf(props)) }),
});

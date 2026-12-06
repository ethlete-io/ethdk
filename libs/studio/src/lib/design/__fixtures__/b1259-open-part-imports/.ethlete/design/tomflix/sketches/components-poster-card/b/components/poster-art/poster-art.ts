import { definePart, drawing, html } from '@design-system';
import type { Title } from '@shared/katalog';
import { POSTER_CARD_STATES, POSTER_CARD_WIDTHS, posterTitleOf, type PosterCardProps } from '@shared/poster-card';
import css from './poster-art.css?inline';

export const posterArt = (title: Title) =>
  html`<span class="tf-poster-art block aspect-2/3 overflow-hidden">
    ${
      title.poster
        ? html`<img
            class="block size-full object-cover"
            src="${title.posterSmall ?? title.poster}"
            alt=""
            data-et-carries-title
          />`
        : html`<span
            class="tf-poster-art-fallback flex size-full items-start justify-center pt-[30%]"
            aria-hidden="true"
          >
            <span class="text-[56px] leading-none font-bold">${title.title.charAt(0)}</span>
          </span>`
    }
  </span>`;

export default definePart<PosterCardProps>({
  note: 'The full-bleed poster of a catalog title, or a large initial when the title has no poster.',
  styles: css,
  widths: POSTER_CARD_WIDTHS,
  states: { poster: POSTER_CARD_STATES['film-4k'], 'no-poster': POSTER_CARD_STATES['no-poster'] },
  describe: {
    poster: "Ocean's Eleven's poster at 2:3, cropped to fill.",
    'no-poster': 'Vortex has no poster: its initial set large in the upper half, leaving the foot to the caption.',
  },
  render: (props) => drawing({ body: posterArt(posterTitleOf(props)) }),
});

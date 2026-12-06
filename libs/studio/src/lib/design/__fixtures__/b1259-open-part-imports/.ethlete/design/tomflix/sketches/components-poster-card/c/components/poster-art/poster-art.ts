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
        : html`<span class="flex size-full flex-col justify-end gap-1.5 p-3">
            <span class="line-clamp-3 text-[16px] leading-tight font-bold tracking-wide uppercase">${title.title}</span>
            <span class="tf-poster-art-rule block h-0.5 w-6"></span>
          </span>`
    }
  </span>`;

export default definePart<PosterCardProps>({
  note: 'The poster of a catalog title, or its title set as a type poster when the title has no poster.',
  styles: css,
  widths: POSTER_CARD_WIDTHS,
  states: { poster: POSTER_CARD_STATES['film-4k'], 'no-poster': POSTER_CARD_STATES['no-poster'] },
  describe: {
    poster: "Ocean's Eleven's poster at 2:3, cropped to fill.",
    'no-poster': 'Vortex has no poster: its title in capitals at the foot over an accent rule, like a type poster.',
  },
  render: (props) => drawing({ body: posterArt(posterTitleOf(props)) }),
});

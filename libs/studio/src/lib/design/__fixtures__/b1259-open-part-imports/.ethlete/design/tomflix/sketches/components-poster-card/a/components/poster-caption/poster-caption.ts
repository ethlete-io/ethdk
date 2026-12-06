import { definePart, drawing, html } from '@design-system';
import type { Title } from '@shared/katalog';
import {
  POSTER_CARD_STATES,
  POSTER_CARD_WIDTHS,
  posterSubline,
  posterTitleOf,
  type PosterCardProps,
} from '@shared/poster-card';
import css from './poster-caption.css?inline';

export const posterCaption = (title: Title) =>
  html`<span class="tf-poster-caption flex flex-col gap-0.5 pt-2">
    <span class="truncate text-[13px] leading-[1.3] font-semibold" data-et-skip="TRUNCATED">${title.title}</span>
    <span class="tf-poster-caption-subline truncate text-[12px] leading-[1.3]">${posterSubline(title)}</span>
  </span>`;

export default definePart<PosterCardProps>({
  note: 'The caption under a poster: one line of title, one subline by type.',
  styles: css,
  widths: POSTER_CARD_WIDTHS,
  states: {
    film: POSTER_CARD_STATES['film-4k'],
    series: POSTER_CARD_STATES['series'],
    'long-title': POSTER_CARD_STATES['long-title'],
  },
  describe: {
    film: 'A film: the title and its year.',
    series: 'A series: the title and its season count.',
    'long-title': 'The longest title: one line with an ellipsis.',
  },
  render: (props) => drawing({ body: posterCaption(posterTitleOf(props)) }),
});

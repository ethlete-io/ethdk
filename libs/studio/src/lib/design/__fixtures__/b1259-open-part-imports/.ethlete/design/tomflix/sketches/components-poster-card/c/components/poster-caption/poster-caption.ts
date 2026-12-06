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
  html`<span class="tf-poster-caption flex flex-col gap-0.5 px-2 pt-1.5 pb-2">
    <span class="truncate text-[13px] leading-[1.3] font-semibold" data-et-skip="TRUNCATED">${title.title}</span>
    <span class="tf-poster-caption-subline truncate text-[12px] leading-[1.3]">${posterSubline(title)}</span>
    <span class="tf-poster-caption-versions truncate text-[11px] leading-[1.3] tracking-wide"
      >${title.versions.join(' · ')}</span
    >
  </span>`;

export default definePart<PosterCardProps>({
  note: 'The caption plate under a poster: title, subline by type, and the versions the title comes in.',
  styles: css,
  widths: POSTER_CARD_WIDTHS,
  states: {
    film: POSTER_CARD_STATES['film-4k'],
    series: POSTER_CARD_STATES['series'],
    'long-title': POSTER_CARD_STATES['long-title'],
    'all-formats': POSTER_CARD_STATES['film-new-all-formats'],
  },
  describe: {
    film: 'A film: the title, its year and its versions 4K · 1080p.',
    series: 'A series: the title, its season count and its version.',
    'long-title': 'The longest title: one line with an ellipsis.',
    'all-formats': 'Dune: Part Two in 4K · HDR · 3D: the longest version line.',
  },
  render: (props) => drawing({ body: posterCaption(posterTitleOf(props)) }),
});

import { badge, badgeStyles } from '@ethlete/components/design/badge';
import { control } from '@ethlete/components/design/control';
import { definePart, drawing, html } from '@design-system';
import type { Title } from '@shared/katalog';
import {
  POSTER_CARD_DESCRIBE,
  POSTER_CARD_STATES,
  POSTER_CARD_WIDTHS,
  posterBadge,
  posterTitleOf,
  posterWidth,
  type PosterCard,
  type PosterCardProps,
} from '@shared/poster-card';
import posterArtPart, { posterArt } from '@system/components/poster-art';
import posterCaptionPart, { posterCaption } from '@system/components/poster-caption';
import css from './poster-card.css?inline';

const badgeOf = (title: Title) => {
  const label = posterBadge(title);

  if (!label) return '';

  return html`<span class="absolute top-1.5 left-1.5 flex">
    ${badge({ label, variant: 'filled', size: 'sm', attributes: `data-poster-badge="${title.isNew ? 'new' : 'format'}"` })}
  </span>`;
};

export const posterCard: PosterCard = (title, options) =>
  control(
    html`<a
      class="tf-poster-card relative block min-w-0 overflow-hidden rounded-2xl no-underline"
      href="#"
      ${posterWidth(options)}
    >
      ${posterArt(title)} ${badgeOf(title)}
      <span class="absolute inset-x-0 bottom-0 block">${posterCaption(title)}</span>
    </a>`,
    'poster-card',
  );

export default definePart<PosterCardProps>({
  note: 'The catalog tile as one poster block: caption on a scrim over the poster foot, badge top-left.',
  styles: [badgeStyles, posterArtPart.styles, posterCaptionPart.styles, css].join('\n'),
  widths: POSTER_CARD_WIDTHS,
  controls: { 'poster-card': { kind: 'button', input: ['pointer', 'keyboard'] } },
  states: POSTER_CARD_STATES,
  describe: POSTER_CARD_DESCRIBE,
  render: (props) => drawing({ body: posterCard(posterTitleOf(props)) }),
});

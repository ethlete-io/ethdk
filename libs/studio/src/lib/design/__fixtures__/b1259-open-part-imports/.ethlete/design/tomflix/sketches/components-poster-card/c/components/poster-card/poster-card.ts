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

const tabOf = (title: Title) => {
  const label = posterBadge(title);

  if (!label) return '';

  return html`<span class="tf-poster-card-tab absolute top-0 left-2 flex">
    ${badge({ label, variant: 'filled', size: 'sm', attributes: `data-poster-badge="${title.isNew ? 'new' : 'format'}"` })}
  </span>`;
};

export const posterCard: PosterCard = (title, options) =>
  control(
    html`<a
      class="tf-poster-card block min-w-0 overflow-hidden rounded-[6px] no-underline"
      href="#"
      ${posterWidth(options)}
    >
      <span class="relative block">${posterArt(title)} ${tabOf(title)}</span>
      ${posterCaption(title)}
    </a>`,
    'poster-card',
  );

export default definePart<PosterCardProps>({
  note: 'The catalog tile as a plated card: the badge hangs from the poster edge as a tab, the plate below adds the version list.',
  styles: [badgeStyles, posterArtPart.styles, posterCaptionPart.styles, css].join('\n'),
  widths: POSTER_CARD_WIDTHS,
  controls: { 'poster-card': { kind: 'button', input: ['pointer', 'keyboard'] } },
  states: POSTER_CARD_STATES,
  describe: POSTER_CARD_DESCRIBE,
  render: (props) => drawing({ body: posterCard(posterTitleOf(props)) }),
});

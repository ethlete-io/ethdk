import { definePart, drawing } from '@design-system';
import { heroArrow, heroContent, mergeStyles } from '@shared/hero-parts';
import { HERO_STATES, HERO_TITLES, neighbours, HeroProps, HeroTitle } from '@shared/hero-titles';
import styles from './hero.css?inline';

const GEOMETRY = {
  desktop: {
    section: 'w-360 h-124.5',
    stage: 'top-8 left-[calc(50%-48rem)] h-108.5 w-240',
    previous: 'top-14.75 left-[calc(50%-146rem)] h-95 w-240',
    next: 'top-14.75 left-[calc(50%+50rem)] h-95 w-240',
    image: 'object-center',
    content: 'px-12 pb-9',
  },
  phone: {
    section: 'w-97.5 h-130',
    stage: 'top-6 left-[calc(50%-15.5rem)] h-118 w-77.5',
    previous: 'top-12.5 left-[calc(50%-47.7rem)] h-105 w-77.5',
    next: 'top-12.5 left-[calc(50%+16.7rem)] h-105 w-77.5',
    image: 'object-[45%_center]',
    content: 'px-5 pb-7',
  },
};

const neighbour = (title: HeroTitle, place: string, image: string) =>
  `<div class="absolute overflow-hidden rounded-[1.6rem] border border-(--et-surface-border) ${place}" aria-hidden="true"><img src="${title.backdrop}" alt="" class="absolute inset-0 size-full object-cover ${image}" /><div class="absolute inset-0 bg-(--et-surface-background)/65"></div></div>`;

export default definePart({
  note: 'Hero als Karussell: mittige Bühne mit halb sichtbaren, abgedunkelten Nachbarn, Titel-Logo, Metazeile und „Mehr erfahren“ mittig unten.',
  states: HERO_STATES,
  describe: {
    'series-desktop':
      'Desktop mit der Serie „A Knight of the Seven Kingdoms“: Bühne 960 × 434 mit Nachbarn links und rechts; prüfe, dass das Logo und die Metazeile mit „1 Staffel“ über dem Verlauf lesbar sind.',
    'film-desktop':
      'Desktop mit dem Film „Dune: Part Two“: Metazeile ohne Staffel; prüfe, dass das höhere Logo in 440 × 112 passt und die Pfeile auf den Nachbarn sitzen.',
    'no-logo-desktop':
      'Desktop mit „John Williams: Live in Vienna“ ohne Logo: der Titel steht als Textüberschrift; prüfe, dass er auf zwei Zeilen ruhig mittig steht und lesbar bleibt.',
    'series-phone':
      'Handy mit der Serie: Bühne 310 × 472, Nachbarn nur als schmale Kanten, keine Pfeile; prüfe, dass das Logo in 250 × 84 passt.',
    'film-phone':
      'Handy mit dem Film „Dune: Part Two“; prüfe Logo, Metazeile und Button mittig im unteren Teil der Bühne.',
    'no-logo-phone':
      'Handy mit „John Williams: Live in Vienna“ als Textüberschrift; prüfe den Umbruch und die Lesbarkeit über dem Bild.',
  },
  controls: { button: { kind: 'button', part: 'components/button' } },
  render: async ({ title: key, device }: HeroProps) => {
    const title = HERO_TITLES[key];
    const { previous, next } = neighbours(key);
    const g = GEOMETRY[device];
    const content = await heroContent(title, device, 'center');
    const arrows =
      device === 'desktop' ? await Promise.all([heroArrow('previous', previous), heroArrow('next', next)]) : [];
    const [left, right] = arrows;

    return drawing({
      body: `<section class="tfx-hero relative overflow-hidden bg-(--et-surface-background) text-(--et-surface-text) ${g.section}" data-et-skip="CLIPPED" aria-roledescription="Karussell" aria-label="Empfohlene Titel">
        <div aria-hidden="true" class="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center opacity-45 blur-[8rem]" style="background-image: url('${title.backdrop}')"></div>
        <div class="absolute inset-0 bg-linear-to-b from-transparent to-(--et-surface-background) to-95%"></div>
        ${neighbour(previous, g.previous, g.image)}
        ${neighbour(next, g.next, g.image)}
        <div class="absolute overflow-hidden rounded-[1.6rem] border border-(--et-surface-border) ${g.stage}" aria-roledescription="Folie">
          <img src="${title.backdrop}" alt="" class="absolute inset-0 size-full object-cover ${g.image}" />
          <div class="tfx-hero-shade absolute inset-0"></div>
          <div class="absolute inset-x-0 bottom-0 ${g.content}">${content.body}</div>
        </div>
        ${left ? `<div class="absolute top-1/2 left-7 -translate-y-1/2">${left.body}</div>` : ''}
        ${right ? `<div class="absolute top-1/2 right-7 -translate-y-1/2">${right.body}</div>` : ''}
      </section>`,
      styles: mergeStyles([content, ...arrows], styles),
    });
  },
});

import { definePart, drawing } from '@design-system';
import { heroArrow, heroContent, heroDots, mergeStyles } from '@shared/hero-parts';
import { HERO_STATES, HERO_TITLES, neighbours, HeroProps } from '@shared/hero-titles';
import styles from './hero.css?inline';

const GEOMETRY = {
  desktop: {
    section: 'w-360 h-140',
    image: 'object-[center_30%]',
    content: 'left-12 bottom-14 w-130',
    controls: 'right-12 bottom-14',
  },
  phone: {
    section: 'w-97.5 h-130',
    image: 'object-[45%_center]',
    content: 'inset-x-5 bottom-14',
    controls: 'left-5 bottom-7',
  },
};

export default definePart({
  note: 'Hero randlos über die volle Breite: Titel-Logo, Metazeile und „Mehr erfahren“ links unten über einem Verlauf, Punkte für die Position.',
  states: HERO_STATES,
  describe: {
    'series-desktop':
      'Desktop mit der Serie „A Knight of the Seven Kingdoms“ randlos: Inhalt links unten; prüfe, dass Logo und Metazeile mit „1 Staffel“ auf dem Verlauf von links lesbar sind und rechts das Bild frei bleibt.',
    'film-desktop':
      'Desktop mit dem Film „Dune: Part Two“; prüfe das linksbündige Logo und die Pfeile mit den Punkten rechts unten auf der Höhe des Buttons.',
    'no-logo-desktop':
      'Desktop mit „John Williams: Live in Vienna“ ohne Logo: Textüberschrift links; prüfe Umbruch und Lesbarkeit über dem roten Vorhang.',
    'series-phone':
      'Handy mit der Serie randlos: Inhalt unten links, Punkte darunter, keine Pfeile; prüfe, dass das Logo in 250 × 84 passt.',
    'film-phone':
      'Handy mit dem Film „Dune: Part Two“; prüfe, dass Logo, Metazeile und Button links über dem Verlauf stehen.',
    'no-logo-phone':
      'Handy mit „John Williams: Live in Vienna“ als Textüberschrift; prüfe den Umbruch auf der Handybreite.',
  },
  controls: { button: { kind: 'button', part: 'components/button' } },
  render: async ({ title: key, device }: HeroProps) => {
    const title = HERO_TITLES[key];
    const { index, previous, next } = neighbours(key);
    const g = GEOMETRY[device];
    const content = await heroContent(title, device, 'start');
    const arrows =
      device === 'desktop' ? await Promise.all([heroArrow('previous', previous), heroArrow('next', next)]) : [];
    const [left, right] = arrows;

    return drawing({
      body: `<section class="tfx-hero relative overflow-hidden bg-(--et-surface-background) text-(--et-surface-text) ${g.section}" data-et-skip="CLIPPED" aria-roledescription="Karussell" aria-label="Empfohlene Titel">
        <img src="${title.backdrop}" alt="" class="absolute inset-0 size-full object-cover ${g.image}" />
        <div class="tfx-hero-scrim-side absolute inset-0"></div>
        <div class="tfx-hero-scrim-bottom absolute inset-0"></div>
        <div class="absolute ${g.content}" aria-roledescription="Folie">${content.body}</div>
        <div class="absolute flex items-center gap-4 ${g.controls}">${left?.body ?? ''}${heroDots(index)}${right?.body ?? ''}</div>
      </section>`,
      styles: mergeStyles([content, ...arrows], styles),
    });
  },
});

import { definePart, drawing } from '@design-system';
import { heroArrow, heroContent, heroDots, mergeStyles } from '@shared/hero-parts';
import { HERO_STATES, HERO_TITLES, neighbours, HeroProps } from '@shared/hero-titles';
import styles from './hero.css?inline';

export default definePart({
  note: 'Hero geteilt: Bild rechts, Titel-Logo, Metazeile und „Mehr erfahren“ links in einer Spalte auf der Seitenfläche; am Handy Bild oben, Text darunter.',
  states: HERO_STATES,
  describe: {
    'series-desktop':
      'Desktop mit der Serie „A Knight of the Seven Kingdoms“ geteilt: Textspalte links auf der Fläche, Bild rechts; prüfe, dass das Bild weich in die Fläche übergeht und die Metazeile „1 Staffel“ zeigt.',
    'film-desktop':
      'Desktop mit dem Film „Dune: Part Two“; prüfe das Logo in der linken Spalte und Pfeile mit Punkten unter dem Button.',
    'no-logo-desktop':
      'Desktop mit „John Williams: Live in Vienna“ ohne Logo: Textüberschrift in der linken Spalte; prüfe, dass sie auf der Fläche ruhig steht.',
    'series-phone':
      'Handy mit der Serie: Bild oben in 16:9, Logo, Metazeile und Button darunter auf der Fläche; prüfe den Übergang vom Bild in die Fläche.',
    'film-phone':
      'Handy mit dem Film „Dune: Part Two“; prüfe das linksbündige Logo unter dem Bild und die Punkte darunter.',
    'no-logo-phone': 'Handy mit „John Williams: Live in Vienna“ als Textüberschrift unter dem Bild; prüfe den Umbruch.',
  },
  controls: { button: { kind: 'button', part: 'components/button' } },
  render: async ({ title: key, device }: HeroProps) => {
    const title = HERO_TITLES[key];
    const { index, previous, next } = neighbours(key);
    const content = await heroContent(title, device, 'start');

    if (device === 'phone') {
      return drawing({
        body: `<section class="tfx-hero relative flex w-97.5 flex-col overflow-hidden bg-(--et-surface-background) pb-7 text-(--et-surface-text)" data-et-skip="CLIPPED" aria-roledescription="Karussell" aria-label="Empfohlene Titel">
          <div class="relative h-55 w-full">
            <img src="${title.backdrop}" alt="" class="absolute inset-0 size-full object-cover object-[45%_center]" />
            <div class="tfx-hero-fade-bottom absolute inset-0"></div>
          </div>
          <div class="relative flex flex-col gap-6 px-5" aria-roledescription="Folie">${content.body}${heroDots(index)}</div>
        </section>`,
        styles: mergeStyles([content], styles),
      });
    }

    const arrows = await Promise.all([heroArrow('previous', previous), heroArrow('next', next)]);
    const [left, right] = arrows;

    return drawing({
      body: `<section class="tfx-hero relative h-120 w-360 overflow-hidden bg-(--et-surface-background) text-(--et-surface-text)" data-et-skip="CLIPPED" aria-roledescription="Karussell" aria-label="Empfohlene Titel">
        <div class="absolute inset-y-0 right-0 w-[62%]">
          <img src="${title.backdrop}" alt="" class="absolute inset-0 size-full object-cover object-[center_30%]" />
          <div class="tfx-hero-fade-start absolute inset-0"></div>
          <div class="tfx-hero-fade-bottom absolute inset-0"></div>
        </div>
        <div class="absolute inset-y-0 left-12 flex w-130 flex-col justify-center gap-8" aria-roledescription="Folie">
          ${content.body}
          <div class="flex items-center gap-4">${left?.body ?? ''}${heroDots(index)}${right?.body ?? ''}</div>
        </div>
      </section>`,
      styles: mergeStyles([content, ...arrows], styles),
    });
  },
});

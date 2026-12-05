import { iconMarkup } from '@ethlete/components/design/icon';
import { SDK_ICONS } from '@ethlete/components/design/icon-set';
import { renderSystemPart, DrawnPart } from '@design-system';
import button from '@system/components/button';
import heroCss from './hero-parts.css?inline';
import { HERO_ORDER, Device, HeroTitle } from './hero-titles';

type HeroAlign = 'center' | 'start';

const findIcon = (name: string) => {
  const icon = SDK_ICONS.find((each) => each.name === name);
  if (!icon) throw new Error(`SDK icon ${name} missing`);
  return icon;
};

const chevron = findIcon('et-chevron');

const LOGO_BOX = { desktop: 'max-w-110 max-h-28', phone: 'max-w-62.5 max-h-21' };
const TEXT_TITLE = { desktop: 'text-[4rem] leading-12.5', phone: 'text-[2.6rem] leading-9' };

const heading = (title: HeroTitle, device: Device, align: HeroAlign) =>
  title.logo
    ? `<div class="flex ${align === 'center' ? 'justify-center' : 'justify-start'}"><img src="${title.logo.src}" alt="${title.title}" data-et-carries-title width="${title.logo.width}" height="${title.logo.height}" class="block h-auto w-auto object-contain brightness-150 drop-shadow-lg ${LOGO_BOX[device]}" /></div>`
    : `<h2 class="tfx-hero-text-title m-0 max-w-4xl font-bold tracking-tight text-balance text-(--et-surface-text) ${TEXT_TITLE[device]}">${title.title}</h2>`;

const meta = (title: HeroTitle, align: HeroAlign) =>
  `<p class="m-0 flex flex-wrap gap-x-1.5 text-[1.2rem] leading-5 text-(--et-surface-text-muted) ${align === 'center' ? 'justify-center' : 'justify-start'}">${title.meta
    .map((segment) => `<span class="whitespace-nowrap">${segment}</span>`)
    .join('<span aria-hidden="true">·</span>')}</p>`;

const join = (drawn: DrawnPart[], body: string): DrawnPart => ({
  body,
  styles: [...new Set([heroCss, ...drawn.map((each) => each.styles)])].join('\n'),
});

export const heroContent = async (title: HeroTitle, device: Device, align: HeroAlign): Promise<DrawnPart> => {
  const cta = await renderSystemPart(button, { label: 'Mehr erfahren', variant: 'filled', color: 'surface' });
  const gap = device === 'desktop' ? 'gap-5' : 'gap-4';
  const items = align === 'center' ? 'items-center text-center' : 'items-start text-left';

  return join(
    [cta],
    `<div class="flex flex-col ${gap} ${items}">${heading(title, device, align)}${meta(title, align)}<div class="*:contents">${cta.body}</div></div>`,
  );
};

export const heroArrow = async (direction: 'previous' | 'next', target: HeroTitle): Promise<DrawnPart> => {
  const label = direction === 'previous' ? `Vorheriger Titel: ${target.title}` : `Nächster Titel: ${target.title}`;
  const arrow = await renderSystemPart(button, {
    iconOnly: true,
    icon: iconMarkup(chevron, `tfx-hero-chevron--${direction}`),
    ariaLabel: label,
    variant: 'tonal',
    color: 'surface',
  });

  return join([arrow], `<div class="tfx-hero-arrow *:contents">${arrow.body}</div>`);
};

export const heroDots = (index: number) =>
  `<div class="flex items-center gap-1.5" role="img" aria-label="Titel ${index + 1} von ${HERO_ORDER.length}">${HERO_ORDER.map(
    (_, each) =>
      `<span class="block h-1.5 rounded-full ${each === index ? 'w-5 bg-(--et-surface-text)' : 'w-1.5 bg-(--et-surface-text)/35'}"></span>`,
  ).join('')}</div>`;

export const mergeStyles = (drawn: DrawnPart[], extra: string) =>
  [...new Set([...drawn.map((each) => each.styles), extra])].join('\n');

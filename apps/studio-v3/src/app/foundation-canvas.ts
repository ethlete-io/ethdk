// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; node cannot resolve an extensionless value import
import type { ChatDesign } from './chat-design';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; node cannot resolve an extensionless value import
import type { CanvasOption, CanvasRound } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AdoptedDirection, GuideStep, PaletteColors, SiteIcons } from './studio-state';
import { productThemesOf } from './direction-theme.ts';
import { adoptedSiteOf } from './logo-canvas.ts';

type Foundation = { rounds: CanvasRound[]; current: CanvasOption | null; adoptedRound: number | null };

/** Stands in for a palette still being drawn, so its hidden view is as tall as with a real one. */
const BLANK_PALETTE: PaletteColors = {
  primary: '#000000',
  accent: '#000000',
  background: '#000000',
  surface: '#000000',
  border: '#000000',
  text: '#000000',
  textMuted: '#000000',
  success: '#000000',
  warning: '#000000',
  danger: '#000000',
};

/** The canvas of the Farben, Schrift, Abstände or Icons step; null for any other step or one whose earlier steps are not adopted. */
export const foundationCanvasOf = (
  chat: ChatDesign,
  { step, adopted }: { step: GuideStep; adopted: AdoptedDirection },
): Foundation | null => {
  const site = adoptedSiteOf(chat, adopted);
  const iconsOf = (svgKey: string): SiteIcons => ({ svgs: chat.iconSvgs[svgKey] ?? {} });
  const currentOf = (own: object): CanvasOption => ({ ...(own as CanvasOption), recommended: false, ...site });

  if (step === 'icons' && chat.colors && chat.typography) {
    const viewOf = ({ name, style }: { name: string; style: string }) =>
      ({ name: 'icons', ground: site.palette, set: { name, style } }) as const;

    return {
      rounds: chat.iconRounds
        .map((round) => ({
          number: round.number,
          note: round.note,
          replies: round.replies,
          title: 'Icons',
          plural: 'Iconsets',
          options: round.sets
            .filter((choice) => Object.keys(chat.iconSvgs[choice.svgKey] ?? {}).length)
            .map((choice) => ({
              ...choice,
              ...site,
              icons: iconsOf(choice.svgKey),
              view: viewOf(choice),
            })),
        }))
        .filter((round) => round.options.length),
      current: chat.icons ? { ...currentOf(chat.icons), view: viewOf(chat.icons) } : null,
      adoptedRound: chat.icons?.round ?? null,
    };
  }

  if (step === 'abstaende' && chat.colors && chat.typography) {
    const view = { name: 'abstaende', ground: site.palette } as const;

    return {
      rounds: chat.spacingRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Abstände',
        plural: 'Abstandsskalen',
        options: round.scales.map((scale) => ({
          ...scale,
          ...site,
          spacing: scale.inWork ? site.spacing : scale,
          view,
        })),
      })),
      current: chat.spacing ? { ...currentOf(chat.spacing), view } : null,
      adoptedRound: chat.spacing?.round ?? null,
    };
  }

  if (step === 'schrift' && chat.colors) {
    const view = { name: 'schrift', ground: site.palette } as const;

    return {
      rounds: chat.typographyRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Schrift',
        plural: 'Schriftpaare',
        options: round.pairings.map((pairing) => ({
          ...pairing,
          ...site,
          typography: pairing.inWork ? site.typography : pairing,
          view,
        })),
      })),
      current: chat.typography ? { ...currentOf(chat.typography), view } : null,
      adoptedRound: chat.typography?.round ?? null,
    };
  }

  if (step === 'farben') {
    const view = { name: 'farben', ground: site.palette } as const;

    return {
      rounds: chat.colorRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Farben',
        plural: 'Paletten',
        options: round.palettes.map((palette) => ({
          ...palette,
          ...site,
          palette: palette.inWork
            ? { ...BLANK_PALETTE, ...(chat.base === 'sdk' && { themes: productThemesOf(adopted, null) }) }
            : chat.base === 'sdk'
              ? { ...palette.colors, themes: productThemesOf(adopted, palette.colors) }
              : palette.colors,
          view,
        })),
      })),
      current: {
        ...currentOf(chat.colors ?? adopted),
        palette: site.palette ?? (chat.base === 'sdk' ? { themes: productThemesOf(adopted, null) } : null),
        view,
      },
      adoptedRound: chat.colors?.round ?? null,
    };
  }

  return null;
};

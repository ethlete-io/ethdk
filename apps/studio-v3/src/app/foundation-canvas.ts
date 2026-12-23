// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; node cannot resolve an extensionless value import
import type { CanvasOption, CanvasRound } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { AdoptedDirection, Chat, GuideStep, SiteIcons } from './studio-bridge';
import { adoptedSiteOf } from './logo-canvas.ts';

type Foundation = { rounds: CanvasRound[]; current: CanvasOption | null; adoptedRound: number | null };

/** The canvas of the Farben, Schrift, Abstände or Icons step; null for any other step or one whose earlier steps are not adopted. */
export const foundationCanvasOf = (
  chat: Chat,
  { step, adopted }: { step: GuideStep; adopted: AdoptedDirection },
): Foundation | null => {
  const site = adoptedSiteOf(chat, adopted);
  const iconsOf = (svgKey: string, cardIcons: string[]): SiteIcons => ({
    svgs: chat.iconSvgs[svgKey] ?? {},
    cardIcons,
  });
  const currentOf = (own: object): CanvasOption => ({ ...(own as CanvasOption), recommended: false, ...site });

  if (step === 'icons' && chat.colors && chat.typography) {
    const viewOf = ({ name, style }: { name: string; style: string }) =>
      ({ name: 'icons', ground: site.palette, set: { name, style } }) as const;

    return {
      rounds: chat.iconRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Icons',
        plural: 'Iconsets',
        options: round.sets.map((choice) => ({
          ...choice,
          ...site,
          icons: iconsOf(choice.svgKey, round.cardIcons),
          view: viewOf(choice),
        })),
      })),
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
        options: round.scales.map((scale) => ({ ...scale, ...site, spacing: scale, view })),
      })),
      current: { ...currentOf(chat.spacing ?? chat.typography), view },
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
        options: round.pairings.map((pairing) => ({ ...pairing, ...site, typography: pairing, view })),
      })),
      current: { ...currentOf(chat.typography ?? chat.colors), view },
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
        options: round.palettes.map((palette) => ({ ...palette, ...site, palette: palette.colors, view })),
      })),
      current: { ...currentOf(chat.colors ?? adopted), view },
      adoptedRound: chat.colors?.round ?? null,
    };
  }

  return null;
};

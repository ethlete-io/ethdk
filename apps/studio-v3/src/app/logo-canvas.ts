// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; node cannot resolve an extensionless value import
import type { CanvasOption, CanvasRound } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { AdoptedDirection, Chat } from './studio-bridge';

type SiteChat = Pick<Chat, 'colors' | 'typography' | 'spacing' | 'icons' | 'iconSvgs'>;
type LogoChat = SiteChat & Pick<Chat, 'logo' | 'logoRounds' | 'logoSvgs'>;

/** The sample site of the adopted direction with every foundation adopted so far; one not adopted yet is null. */
export const adoptedSiteOf = (chat: SiteChat, direction: AdoptedDirection) => ({
  direction,
  palette: chat.colors?.colors ?? null,
  typography: chat.typography,
  spacing: chat.spacing,
  icons: chat.icons ? { svgs: chat.iconSvgs[chat.icons.svgKey] ?? {}, cardIcons: chat.icons.cardIcons } : null,
});

/** Stands in for a logo still being drawn, so its hidden sample site is as tall as with the real one. */
const BLANK_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';

/** The Logo step's canvas: each logo of each round in the navigation of the adopted direction's sample site. */
export const logoCanvasOf = (
  chat: LogoChat,
  direction: AdoptedDirection,
): { rounds: CanvasRound[]; current: CanvasOption; adoptedRound: number | null } => {
  const site = adoptedSiteOf(chat, direction);
  const logo = chat.logo;

  return {
    rounds: chat.logoRounds.map((round) => ({
      number: round.number,
      note: round.note,
      replies: round.replies,
      title: 'Logo',
      plural: 'Logos',
      options: round.logos.map((choice) => ({
        ...choice,
        ...site,
        logo: chat.logoSvgs[[round.number, choice.id].join(':')] ?? (choice.inWork ? BLANK_LOGO : null),
      })),
    })),
    current: logo
      ? { ...logo, recommended: false, ...site, logo: chat.logoSvgs['adopted'] ?? null }
      : { ...direction, recommended: false, ...site },
    adoptedRound: logo?.round ?? null,
  };
};

/** The Startseite step's canvas before the page exists: the layout rounds, and nothing else while there are none. */
export const layoutCanvasOf = (
  chat: SiteChat & Pick<Chat, 'layoutRounds' | 'logoSvgs'>,
  direction: AdoptedDirection,
): { rounds: CanvasRound[]; current: null; adoptedRound: null } => {
  const site = adoptedSiteOf(chat, direction);

  return {
    rounds: chat.layoutRounds.map((round) => ({
      number: round.number,
      note: round.note,
      replies: round.replies,
      title: round.name ?? 'Startseite',
      plural: 'Seiten',
      options: round.variants.map((variant) => ({
        id: variant.id,
        name: variant.name,
        recommended: variant.recommended,
        inWork: variant.inWork,
        ...site,
        logo: chat.logoSvgs['adopted'] ?? null,
        page: variant.page,
        drawing: variant.drawing ?? null,
      })),
    })),
    current: null,
    adoptedRound: null,
  };
};

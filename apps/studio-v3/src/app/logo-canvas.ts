// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; node cannot resolve an extensionless value import
import type { CanvasOption, CanvasRound } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AdoptedDirection, Chat, Direction, LogoChoice, PageLook } from './studio-state';

type SiteChat = Pick<Chat, 'colors' | 'typography' | 'spacing' | 'icons' | 'iconSvgs' | 'logoSvgs'>;
type LogoChat = SiteChat & Pick<Chat, 'logo' | 'logoRounds'>;

/** The adopted direction with every foundation adopted so far; one not adopted yet is null. */
export const adoptedSiteOf = (chat: SiteChat, direction: Direction) => ({
  direction,
  palette: chat.colors?.colors ?? null,
  typography: chat.typography,
  spacing: chat.spacing,
  icons: chat.icons ? { svgs: chat.iconSvgs[chat.icons.svgKey] ?? {} } : null,
  logo: chat.logoSvgs['adopted'] ?? null,
  logoInverse: chat.logoSvgs['adopted:inverse'] ?? null,
});

const siteOfLook = (
  chat: SiteChat & Partial<Pick<Chat, 'logo'>>,
  {
    look: {
      direction,
      foundations: { farben, schrift, abstaende, icons },
    },
    adopted,
  }: { look: PageLook; adopted: Direction | null },
) => ({
  ...adoptedSiteOf(chat, {
    ...direction,
    sample: { brand: adopted?.sample.brand ?? chat.logo?.name ?? '' },
  }),
  palette: farben.colors,
  typography: schrift,
  spacing: abstaende,
  icons: { svgs: chat.iconSvgs[icons.svgKey] ?? {} },
});

/** Stands in for a logo still being drawn, so its hidden view is as tall as with the real one. */
const BLANK_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';

const NEUTRAL_COLORS = { primary: '#444444', background: '#ffffff', text: '#1a1a1a' };

/** The ground a logo is shown on while no direction stands: its own colours, the rest neutral. */
const groundOf = ({ id, name, why, colors }: Pick<LogoChoice, 'id' | 'name' | 'why' | 'colors'>): Direction => ({
  id,
  name,
  why,
  recommended: false,
  colors: colors ?? NEUTRAL_COLORS,
  fonts: { heading: 'Inter', body: 'Inter' },
  radius: 0,
  sample: { brand: name },
});

/** The Logo step's canvas: the drawing of each logo on the grounds and at the small sizes it has to work in. */
export const logoCanvasOf = (
  chat: LogoChat,
  direction: AdoptedDirection | null,
): { rounds: CanvasRound[]; current: CanvasOption | null; adoptedRound: number | null } => {
  const siteOf = (choice: Parameters<typeof groundOf>[0]) => adoptedSiteOf(chat, direction ?? groundOf(choice));
  const logo = chat.logo;
  const viewOf = (key: string) =>
    ({
      name: 'logo',
      ground: chat.colors?.colors ?? null,
      drawings: {
        small: chat.logoSvgs[`${key}:small`] ?? null,
        inverse: chat.logoSvgs[`${key}:inverse`] ?? null,
      },
    }) as const;

  return {
    rounds: chat.logoRounds
      .map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Logo',
        plural: 'Logos',
        options: round.logos
          .filter((choice) => choice.inWork || chat.logoSvgs[`${round.number}:${choice.id}`])
          .map((choice) => ({
            ...choice,
            ...siteOf(choice),
            view: viewOf(`${round.number}:${choice.id}`),
            logo: chat.logoSvgs[`${round.number}:${choice.id}`] ?? BLANK_LOGO,
            logoInverse: chat.logoSvgs[`${round.number}:${choice.id}:inverse`] ?? null,
          })),
      }))
      .filter((round) => round.options.length),
    current: logo ? { ...logo, recommended: false, ...siteOf(logo), view: viewOf('adopted') } : null,
    adoptedRound: logo?.round ?? null,
  };
};

export const layoutCanvasOf = (
  chat: SiteChat & Pick<Chat, 'layoutRounds'> & Partial<Pick<Chat, 'logo'>>,
  direction: AdoptedDirection | null,
): { rounds: CanvasRound[]; current: null; adoptedRound: null } => {
  const site = direction && adoptedSiteOf(chat, direction);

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
        ...(variant.look
          ? siteOfLook(chat, { look: variant.look, adopted: direction })
          : (site ?? adoptedSiteOf(chat, groundOf({ ...variant, colors: undefined })))),
        page: variant.page,
        drawing: variant.drawing ?? null,
      })),
    })),
    current: null,
    adoptedRound: null,
  };
};

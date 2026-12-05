import knightBackdrop from '@assets/katalog/a-knight-of-the-seven-kingdoms-2026-hintergrund.webp';
import knightLogo from '@assets/katalog/a-knight-of-the-seven-kingdoms-2026-logo.png';
import duneBackdrop from '@assets/katalog/dune-part-two-2024-hintergrund.webp';
import duneLogo from '@assets/katalog/dune-part-two-2024-logo.png';
import williamsBackdrop from '@assets/katalog/john-williams-live-in-vienna-2020-hintergrund.webp';
import smileBackdrop from '@assets/katalog/smile-siehst-du-es-auch-2022-hintergrund.webp';
import smileLogo from '@assets/katalog/smile-siehst-du-es-auch-2022-logo.png';

type HeroLogo = { src: string; width: number; height: number };

export type HeroTitle = {
  title: string;
  backdrop: string;
  logo?: HeroLogo;
  meta: string[];
};

export const HERO_TITLES = {
  knight: {
    title: 'A Knight of the Seven Kingdoms',
    backdrop: knightBackdrop,
    logo: { src: knightLogo, width: 500, height: 93 },
    meta: ['2026', 'Drama', 'Science-Fiction', '1 Staffel', 'FSK 16'],
  },
  dune: {
    title: 'Dune: Part Two',
    backdrop: duneBackdrop,
    logo: { src: duneLogo, width: 500, height: 150 },
    meta: ['2024', 'Science-Fiction', 'Abenteuer', 'FSK 12'],
  },
  smile: {
    title: 'Smile – Siehst du es auch?',
    backdrop: smileBackdrop,
    logo: { src: smileLogo, width: 500, height: 156 },
    meta: ['2022', 'Horror', 'Mystery', 'FSK 16'],
  },
  williams: {
    title: 'John Williams: Live in Vienna',
    backdrop: williamsBackdrop,
    meta: ['2020', 'Musik'],
  },
} satisfies Record<string, HeroTitle>;

type HeroKey = keyof typeof HERO_TITLES;

export const HERO_ORDER: HeroKey[] = ['knight', 'dune', 'smile', 'williams'];

export const neighbours = (key: HeroKey) => {
  const index = HERO_ORDER.indexOf(key);
  const at = (offset: number) =>
    HERO_TITLES[HERO_ORDER[(index + offset + HERO_ORDER.length) % HERO_ORDER.length] ?? key];

  return { index, previous: at(-1), next: at(1) };
};

export type Device = 'desktop' | 'phone';

export type HeroProps = { title: HeroKey; device: Device };

export const HERO_STATES = {
  'series-desktop': { title: 'knight', device: 'desktop' },
  'film-desktop': { title: 'dune', device: 'desktop' },
  'no-logo-desktop': { title: 'williams', device: 'desktop' },
  'series-phone': { title: 'knight', device: 'phone' },
  'film-phone': { title: 'dune', device: 'phone' },
  'no-logo-phone': { title: 'williams', device: 'phone' },
} as const satisfies Record<string, HeroProps>;

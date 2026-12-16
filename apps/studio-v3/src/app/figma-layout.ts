import { BOARD_STATES, BOARD_VARIANTS, ProductNode, roundsOfNode } from './frames.data';

export type FigmaFrameKind = 'set' | 'desktop' | 'phone' | 'variant' | 'token';

export type FigmaFrame = {
  id: string;
  label: string;
  kind: FigmaFrameKind;
  x: number;
  y: number;
  w: number;
  h: number;
};

export const LABEL_OFFSET = 28;

export const SET_VARIANTS = BOARD_VARIANTS;
export const SET_STATES = BOARD_STATES;

const GAP = 80;

export const layoutOf = (node: ProductNode): FigmaFrame[] => {
  const rounds = roundsOfNode(node);
  const second = rounds[1]?.variants ?? [];

  if (node.kind === 'baustein') {
    const set: FigmaFrame = {
      id: 'set',
      label: `${node.name} · Komponentensatz`,
      kind: 'set',
      x: 0,
      y: 0,
      w: 680,
      h: 340,
    };
    const extra = second.map((label, index): FigmaFrame => ({
      id: `r2-${index}`,
      label: `Runde 2 · ${label}`,
      kind: 'variant',
      x: set.w + GAP,
      y: index * (150 + 20 + LABEL_OFFSET),
      w: 360,
      h: 150,
    }));

    return [set, ...extra];
  }

  if (node.kind === 'seite') {
    const desktop: FigmaFrame = {
      id: 'desktop',
      label: `${node.name} · Desktop`,
      kind: 'desktop',
      x: 0,
      y: 0,
      w: 720,
      h: 480,
    };
    const phone: FigmaFrame = {
      id: 'phone',
      label: `${node.name} · Handy`,
      kind: 'phone',
      x: 720 + GAP,
      y: 0,
      w: 240,
      h: 480,
    };
    const extra = second.map((label, index): FigmaFrame => ({
      id: `r2-${index}`,
      label: `Runde 2 · ${label}`,
      kind: 'variant',
      x: index * (360 + GAP),
      y: 480 + GAP + LABEL_OFFSET,
      w: 360,
      h: 240,
    }));

    return [desktop, phone, ...extra];
  }

  const tokens = [1, 2, 3, 4, 5, 6].map((token, index): FigmaFrame => ({
    id: `token-${token}`,
    label: `${node.name} ${token}`,
    kind: 'token',
    x: (index % 3) * (240 + 48),
    y: Math.floor(index / 3) * (180 + 48 + LABEL_OFFSET),
    w: 240,
    h: 180,
  }));

  return tokens;
};

export const boundsOf = (frames: FigmaFrame[]) => {
  const left = Math.min(...frames.map((frame) => frame.x));
  const top = Math.min(...frames.map((frame) => frame.y - LABEL_OFFSET));
  const right = Math.max(...frames.map((frame) => frame.x + frame.w));
  const bottom = Math.max(...frames.map((frame) => frame.y + frame.h));

  return { left, top, width: right - left, height: bottom - top };
};

export type FigmaSelection = { id: string; label: string; props: [string, string][] };

export type FigmaPin = { x: number; y: number; text: string };

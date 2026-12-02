import { CommentThread, ThreadMessage } from '../design-parts/comment-flow/thread-card.component';
import { PartTree } from '../design-parts/part-tree/part-tree.component';
import { SYSTEM_LABELS } from '../i18n/system-labels';
import { BuildBlocker, BuildReadyStatus } from '../design-parts/system-page/build-ready-footer.component';
import {
  BuildReadySample,
  OpenPointGroup,
  PartException,
  PlacedComment,
} from '../design-parts/system-page/system-page-sample';

export const FARN_SYSTEM_PART = 'quantity-stepper';

const FARN_MOTION_STATES = ['minus', 'count', 'plus', 'add', 'hover', 'active', 'focus-visible'];

export const FARN_SYSTEM_OPEN_POINTS: OpenPointGroup[] = [
  { icon: 'grid', lines: [{ text: SYSTEM_LABELS.noControls, detail: 'controls' }] },
  { icon: 'warning', lines: [{ text: 'label liegt unter der Kontrastregel', detail: 'add' }] },
  { icon: 'comment', lines: [{ text: SYSTEM_LABELS.commentAnswered, detail: 'minus · hover' }] },
  { icon: 'error', lines: [{ text: 'Kein App-Code verknüpft', detail: 'implements' }] },
  {
    icon: 'flow',
    lines: FARN_MOTION_STATES.flatMap((from) =>
      FARN_MOTION_STATES.filter((to) => to !== from).map((to) => ({ text: `${from} → ${to}`, detail: 'motion' })),
    ),
  },
];

export const FARN_SYSTEM_EXCEPTIONS: PartException[] = [
  { rule: 'add/UNBOUND-INPUT', reason: 'Das Label kommt aus einem Beispieltext.', reopened: false },
  { rule: 'count/CONTRAST', reason: 'Die Ziffer liegt bewusst unter 3:1.', reopened: true },
];

const FARN_EMBEDDED_BLOCKER: BuildBlocker = {
  kind: 'embedded',
  text: 'components/shop-bar ist nicht baubereit',
  part: 'components/shop-bar',
};

const farnBlockers = (openCount: number): BuildBlocker[] => [
  { kind: 'open-point', text: `${openCount} offene Punkte und Ausnahmen` },
  FARN_EMBEDDED_BLOCKER,
  { kind: 'problem', text: 'APP-SPEC: quantity-stepper.component.spec.ts schlägt fehl' },
  { kind: 'compare', text: 'hover weicht vom Design ab' },
];

export const farnBuildReadyOf = (sample: BuildReadySample, openCount: number): BuildReadyStatus => {
  switch (sample) {
    case 'checking':
      return { state: 'checking' };
    case 'ready':
      return { state: 'ready' };
    case 'one-blocker':
      return { state: 'blocked', blockers: [FARN_EMBEDDED_BLOCKER] };
    case 'blocked-checking':
      return {
        state: 'blocked',
        blockers: [{ kind: 'problem', text: 'HARDCODED-COLOR: quantity-stepper.component.css' }, FARN_EMBEDDED_BLOCKER],
      };
    case 'direct-edit':
      return {
        state: 'blocked',
        blockers: [
          { kind: 'direct-edit', text: SYSTEM_LABELS.directEdit },
          ...farnBlockers(openCount).filter(({ kind }) => kind !== 'compare'),
        ],
      };
    case 'blocked':
      return { state: 'blocked', blockers: farnBlockers(openCount) };
  }
};

export const FARN_SYSTEM_TREE: PartTree = {
  layers: [
    { title: 'Foundations', open: false, parts: [] },
    {
      title: 'Components',
      open: true,
      parts: [
        { name: 'shop-bar' },
        { name: 'product-card' },
        { name: 'pot-picker', warns: true },
        { name: FARN_SYSTEM_PART, selected: true },
      ],
    },
    { title: 'Elements', open: false, parts: [] },
    { title: 'Pages', open: false, parts: [] },
  ],
};

export const FARN_SYSTEM_COMMENTS: PlacedComment[] = [
  {
    id: 'sys-c1',
    at: { x: 22, y: 30 },
    author: 'human',
    initials: 'H',
    when: 'vor 1 Std',
    part: FARN_SYSTEM_PART,
    state: 'add · rest',
    text: 'In den Korb wirkt neben dem Zähler zu blass. Zieh die Fläche an, der Text bleibt wie er ist.',
    replies: 2,
  },
  {
    id: 'sys-c2',
    at: { x: 58, y: 52 },
    author: 'Claude',
    initials: 'C',
    agent: 'claude',
    when: 'vor 3 Min',
    part: FARN_SYSTEM_PART,
    state: 'minus · hover',
    text: 'Hover ist jetzt eine Stufe dunkler. Reicht dir der Abstand zu active noch?',
    replies: 3,
    unread: true,
  },
];

const FARN_SYSTEM_MESSAGES: ThreadMessage[][] = [
  [
    { author: 'human', initials: 'H', own: true, when: 'vor 3 Std', text: 'Die Tonal-Fläche ist zu blass.' },
    { author: 'Claude', initials: 'C', agent: 'claude', when: 'vor 2 Std', text: 'Ich hebe sie um eine Stufe an.' },
    {
      author: 'human',
      initials: 'H',
      own: true,
      when: 'vor 1 Std',
      text: 'In den Korb wirkt neben dem Zähler zu blass. Zieh die Fläche an, der Text bleibt wie er ist.',
    },
  ],
  [
    {
      author: 'human',
      initials: 'H',
      own: true,
      when: 'vor 2 Std',
      text: 'Hover und active liegen zu nah beieinander. Mach hover dunkler.',
    },
    {
      author: 'Claude',
      initials: 'C',
      agent: 'claude',
      when: 'vor 1 Std',
      text: 'Ich mische accent mit 12 % Schwarz. Passt das so?',
    },
    { author: 'human', initials: 'H', own: true, when: 'vor 40 Min', text: 'Noch zu dunkel. Nimm lieber den Token.' },
    {
      author: 'Claude',
      initials: 'C',
      agent: 'claude',
      when: 'vor 3 Min',
      text: 'Hover ist jetzt eine Stufe dunkler. Reicht dir der Abstand zu active noch?',
    },
  ],
];

export const farnSystemThreadOf = (index: number): CommentThread | null => {
  const comment = FARN_SYSTEM_COMMENTS[index];

  return comment
    ? {
        id: comment.id,
        place: `${comment.part} › ${comment.state}`,
        messages: FARN_SYSTEM_MESSAGES[index] ?? [],
      }
    : null;
};

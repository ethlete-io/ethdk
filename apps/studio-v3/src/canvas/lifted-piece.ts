/* eslint-disable ethlete/no-dom-query -- the names are the agent's own css; no Angular query sees them */
import { layersBehind } from './backdrop-layers';

const NAME = 'studio-lifted';
const GROUP = `::view-transition-group(${NAME})`;
const HELD: KeyframeAnimationOptions = { duration: 1, fill: 'both' };
const LIFTED_CSS = `
:root { view-transition-name: none !important; }
::view-transition { pointer-events: none !important; background: none !important; }
${GROUP}, ::view-transition-image-pair(${NAME}), ::view-transition-new(${NAME}) { animation: none !important; }
${GROUP} { transform-origin: 0 0 !important; }
::view-transition-old(${NAME}) { display: none !important; }
::view-transition-new(${NAME}) { mix-blend-mode: normal !important; }`;

export type LiftedPlace = { x: number; y: number; scale: number };

/** An animation that stands still sets a style without a change in the DOM, so no observer of a page hears of it. */
export const heldStyle = (target: Element, { frame, ...options }: { frame: Keyframe } & KeyframeAnimationOptions) => {
  const animation = target.animate([frame, frame], { ...HELD, ...options });
  animation.pause();

  return {
    set: (next: Keyframe) => (animation.effect as KeyframeEffect).setKeyframes([next, next]),
    drop: () => animation.cancel(),
  };
};

const ancestorsOf = (piece: Element, page: Element) => {
  const all: Element[] = [];
  for (let one = piece.parentElement; one && one !== page.parentElement; one = one.parentElement) all.push(one);

  return all;
};

/** What the elements around the piece do to its look, which the browser leaves out above the page. */
const lookAround = (piece: HTMLElement, page: HTMLElement): Keyframe => {
  const around = ancestorsOf(piece, page);
  const styles = around.map((one) => getComputedStyle(one));
  const filters = styles.map(({ filter }) => filter).filter((filter) => filter !== 'none');

  return {
    ...layersBehind(piece, around),
    opacity: styles.reduce((product, { opacity }) => product * Number(opacity), 1),
    filter: filters.join(' ') || 'none',
  };
};

/** Two frames that show the same page carry its names twice, which would end the lift. */
const holdOwnNames = (document: Document) =>
  [...document.body.querySelectorAll('*')]
    .filter((one) => getComputedStyle(one).getPropertyValue('view-transition-name') !== 'none')
    .map((one) => heldStyle(one, { frame: { viewTransitionName: 'none' } }));

/** Draws `piece` above the whole canvas while the piece itself keeps its place in the page, empty. The browser goes on drawing the real element, so nothing is copied. */
export const liftPiece = (piece: HTMLElement, { page, lost }: { page: HTMLElement; lost: () => void }) => {
  const document = piece.ownerDocument;
  const root = document.documentElement;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(LIFTED_CSS);
  const look = lookAround(piece, page);
  const names = holdOwnNames(document);
  names.push(heldStyle(piece, { frame: { viewTransitionName: NAME } }));
  document.adoptedStyleSheets.push(sheet);
  let group: ReturnType<typeof heldStyle> | null = null;
  let isDropped = false;
  let place: LiftedPlace | null = null;
  const frameAt = ({ x, y, scale }: LiftedPlace): Keyframe => ({
    ...look,
    transform: `translate(${x}px, ${y}px) scale(${scale})`,
  });
  const transition = document.startViewTransition(() => undefined);
  const drop = () => {
    if (isDropped) return;
    isDropped = true;
    transition.skipTransition();
    group?.drop();
    for (const name of names) name.drop();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== sheet);
  };
  const lose = () => {
    if (isDropped) return;
    drop();
    lost();
  };
  transition.ready.then(() => {
    if (!isDropped && place) group = heldStyle(root, { frame: frameAt(place), pseudoElement: GROUP });
  }, lose);
  transition.finished.then(lose, lose);

  return {
    isShown: () => !!group,
    moveTo: (next: LiftedPlace) => {
      place = next;
      group?.set(frameAt(next));
    },
    drop,
  };
};

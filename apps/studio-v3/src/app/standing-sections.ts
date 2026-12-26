// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { StartPage } from './studio-state';

/** Which sections the page `file` shows, in their order, and which it leaves out. While `held`, the canvas keeps a page drawn from the files before the change in this order; otherwise it only takes its own arrangement back to it. */
export type StandingSections = { file: string; order: string[]; left: string[]; held: boolean };

type Arrangement = Pick<StandingSections, 'order' | 'left'>;

/** The direct changes to the sections of the page `file`: `past` and `future` hold what undo and redo go to, valid while the chat is `mark` long. */
export type SectionSteps = StandingSections & {
  open: number;
  past: Arrangement[];
  future: Arrangement[];
  mark: number;
};

export type SectionChange =
  | { kind: 'move'; section: string; delta: -1 | 1 }
  | { kind: 'drop'; section: string }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'takeBack' }
  | { kind: 'go' };

const arrangementOf = ({ order, left }: Arrangement): Arrangement => ({ order, left });

const movedOrderOf = (
  now: { page: StartPage; order: string[] },
  { section, delta }: { section: string; delta: -1 | 1 },
) => {
  const { page, order } = now;
  const own = order.filter((id) => page.moves?.[id]);
  const other = own[own.indexOf(section) + delta];
  if (!own.includes(section) || other === undefined) return null;

  return order.map((id) => (id === section ? other : id === other ? section : id));
};

const stepsFor = (
  steps: SectionSteps | null,
  { page, mark }: { page: StartPage; mark: number },
): SectionSteps | null => {
  const file = page.component?.file;
  if (!file) return null;
  if (steps?.file === file && steps.open) return steps;
  const order = page.sections.map(({ id }) => id);
  const known = steps?.file === file && steps.mark === mark && steps.order.join() === order.join() ? steps : null;

  return {
    file,
    order,
    left: known?.left ?? [],
    held: false,
    open: 0,
    past: known?.past ?? [],
    future: known?.future ?? [],
    mark,
  };
};

/** The steps once `change` began, or null when Studio does not know what the page shows after it. */
export const begunSteps = (
  steps: SectionSteps | null,
  { page, change, mark }: { page: StartPage; change: SectionChange; mark: number },
): SectionSteps | null => {
  const now = stepsFor(steps, { page, mark });
  if (!now || change.kind === 'go') return null;
  const begun = { ...now, held: true, open: now.open + 1 };
  if (change.kind === 'takeBack') {
    const target = now.past.at(-1);

    return target ? { ...begun, ...target, past: [], future: [] } : null;
  }
  if (change.kind === 'undo' || change.kind === 'redo') {
    const [from, to] = change.kind === 'undo' ? (['past', 'future'] as const) : (['future', 'past'] as const);
    const target = now[from].at(-1);

    return target
      ? { ...begun, ...target, [from]: now[from].slice(0, -1), [to]: [...now[to], arrangementOf(now)] }
      : null;
  }
  const past = [...now.past, arrangementOf(now)];
  if (change.kind === 'drop') {
    const order = now.order.filter((id) => id !== change.section);

    return { ...begun, order, left: [...now.left, change.section], past, future: [] };
  }
  const order = movedOrderOf({ page, order: now.order }, change);

  return order && { ...begun, order, past, future: [] };
};

/** The steps once one change of the page ended, written or not: after the last open one the page as Studio read it counts. */
export const endedSteps = (
  steps: SectionSteps | null,
  { page, mark, isWritten }: { page: StartPage | null; mark: number; isWritten: boolean },
): SectionSteps | null => {
  if (!steps) return null;
  const open = Math.max(0, steps.open - 1);
  const known = isWritten ? steps : { ...steps, past: [], future: [] };
  if (open || page?.component?.file !== steps.file) return { ...known, open, held: open > 0 };
  const order = page.sections.map(({ id }) => id);

  return { ...known, open, held: false, mark, order, left: steps.left.filter((id) => !order.includes(id)) };
};

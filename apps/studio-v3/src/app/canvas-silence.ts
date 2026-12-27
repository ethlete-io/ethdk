/** What the canvas process does while the canvas answers nothing: `stack` is the script it is in, null when it runs none. */
export type CanvasWork = { pid: number; cpuMs: number; stack: string | null };

const ENDLESS_CPU_MS = 15_000;

/**
 * Tells an endless script from a slow canvas, look by look over one silence. Endless is only a canvas that was in a
 * script at every look and used `ENDLESS_CPU_MS` of CPU time on it: one that waits for a busy machine uses none.
 */
export const endlessWork = (limitMs = ENDLESS_CPU_MS) => {
  let first: CanvasWork | null = null;

  return {
    answered: () => (first = null),
    isEndless: (work: CanvasWork | null) => {
      if (!work?.stack) first = null;
      else if (first?.pid !== work.pid) first = work;

      return !!work && !!first && work.cpuMs - first.cpuMs >= limitMs;
    },
  };
};

const DESIGN_FILE = /\/@fs(\/[^\s?#()]*\/\.ethlete\/design\/[^\s?#()]+)/gu;

const decoded = (path: string) => {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};

/** The design files `stack` runs in, as absolute paths. */
export const designFilesIn = (stack: string) => [
  ...new Set([...stack.matchAll(DESIGN_FILE)].map(([, path = '']) => decoded(path))),
];

type HungFrame = {
  id: string;
  selectId?: string;
  page: { component?: { file: string; condition?: unknown } | null } | null;
};

/** The key of a frame that hung. Frame ids like `page:desktop` are shared by all pages, so its file is part of it. */
export const hungKeyOf = ({ id, page }: HungFrame) => `${page?.component?.file ?? ''}|${id}`;

/**
 * The frames to take out: of those whose file the endless script is in the ones still drawing, else all of them; without
 * such a file those still drawing, else all. A state goes on both devices, or the other one would hang next.
 */
export const hungFramesOf = <T extends HungFrame>(
  frames: readonly { frame: T; canvasId: string }[],
  { unsettled, files }: { unsettled: readonly string[]; files: readonly string[] },
) => {
  const named = frames.filter(({ frame }) => files.includes(frame.page?.component?.file ?? ''));
  const candidates = named.length ? named : frames;
  const drawing = candidates.filter(({ canvasId }) => unsettled.includes(canvasId));
  const keyOf = ({ selectId, page }: T) => `${page?.component?.file ?? ''}|${selectId ?? ''}`;
  const states = new Set(drawing.flatMap(({ frame }) => (frame.page?.component?.condition ? [keyOf(frame)] : [])));
  const hung = candidates.filter((one) => drawing.includes(one) || states.has(keyOf(one.frame)));

  return (hung.length ? hung : candidates).map(({ frame }) => frame);
};

/** Whether a change of `paths` can end the hang of a frame that runs `files`. */
export const canEndHang = (files: readonly string[], paths: readonly string[]) =>
  files.some((file) => paths.some((path) => path.startsWith(file.slice(0, file.lastIndexOf('/') + 1))));

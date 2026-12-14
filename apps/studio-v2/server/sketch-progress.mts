import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { currentStepsOf } from '../src/app/progress/current-steps.mts';
import { agentSessionRuns } from './agent-session.mts';
import { partHashOf, readJson, type NoteFile, type SketchJson } from './sketch-actions.mts';

type StampedSketchJson = SketchJson & { readyAt?: string };

type SketchProgress = {
  steps: string[];
  rounds: number;
  red: Set<string>;
  revisions: Map<string, number>;
  directions: Set<string>;
  described: Map<string, string>;
  mode: SketchJson['mode'];
  isReady: boolean;
  isChecking: boolean;
  readyAt: string | undefined;
  drawsAfterReady: boolean;
  awaitingFile: Set<string>;
  written: Set<string>;
};

export const DONE_STEP = 'fertig, wartet auf dich';
const WAITS_FOR_READY_STEP = 'wartet auf ready';
const COMPARING_STEP = 'Studio vergleicht';

const MAX_STEPS = 8;
const DRAWS_PREFIX = 'zeichnet ';

/** The directions named by the drawing steps, in step order. */
export const drawnDirectionsOf = (steps: readonly string[]) => [
  ...new Set(steps.filter((step) => step.startsWith(DRAWS_PREFIX)).map((step) => step.slice(DRAWS_PREFIX.length))),
];
const DIRECTION_KEY = /^[a-z]$/u;

const hashOf = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');

/**
 * Derives the agent's plain progress steps from changes in the design folder: a file written in a direction draws it,
 * a direction that does not compile is being fixed, a note the agent addressed is read, a new round key starts a round,
 * a direction the tool hands out without a new round is being drawn, and a ready sketch or a sub-sketch's chosen mode starts
 * its steps over. The agent's steps end when its session ends or stops reporting; Studio's own comparing step stays.
 */
export const sketchProgress = (options: {
  designRoot: string;
  compiles: (file: string) => Promise<boolean>;
  agentRuns?: (lastActivity: number) => boolean;
}) => {
  const sketches = new Map<string, SketchProgress>();
  const ownWrites = new Map<string, string>();
  const addressed = new Set<string>();
  const closedByHand = new Set<string>();
  const targets = new Map<string, string | undefined>();
  const parents = new Map<string, SketchJson['parent']>();
  const agentRuns = options.agentRuns ?? ((lastActivity) => agentSessionRuns(options.designRoot, lastActivity));
  let lastActivity = Date.now();

  const progressOf = (key: string) => {
    let progress = sketches.get(key);

    if (!progress) {
      progress = {
        steps: [],
        rounds: 0,
        red: new Set(),
        revisions: new Map(),
        directions: new Set(),
        described: new Map(),
        mode: undefined,
        isReady: false,
        isChecking: false,
        readyAt: undefined,
        drawsAfterReady: false,
        awaitingFile: new Set(),
        written: new Set(),
      };
      sketches.set(key, progress);
    }

    return progress;
  };

  const push = (progress: SketchProgress, step: string, direction?: string) => {
    const kept = progress.steps.filter(
      (known) => known !== step && known !== WAITS_FOR_READY_STEP && (!direction || !known.endsWith(` ${direction}`)),
    );
    const { earlier, current } = currentStepsOf([...kept, step]);

    progress.steps = [...earlier, ...(direction ? [...current].sort() : current)].slice(-MAX_STEPS);
  };

  const bump = (progress: SketchProgress, direction: string) =>
    progress.revisions.set(direction, (progress.revisions.get(direction) ?? 0) + 1);

  const directionsIn = (json: SketchJson) => new Set(Object.keys(json.variantInfo ?? {}));

  const descriptionsIn = (json: SketchJson) =>
    new Map(
      Object.entries(json.variantInfo ?? {})
        .filter(([, info]) => info.description !== undefined)
        .map(([direction, info]) => [direction, `${info.description}\n${info.cost ?? ''}`]),
    );

  const forgetDescribedDrawings = (progress: SketchProgress, described: Map<string, string>) => {
    const finished = [...described]
      .filter(([direction, text]) => progress.described.get(direction) !== text)
      .map(([direction]) => direction);
    const stays = finished.filter((direction) => !progress.written.has(direction));

    for (const direction of finished) progress.written.delete(direction);
    for (const direction of stays)
      if (progress.steps.includes(`zeichnet ${direction}`)) progress.awaitingFile.add(direction);
    progress.steps = progress.steps.filter(
      (step) => !finished.some((direction) => step === `zeichnet ${direction}` && !stays.includes(direction)),
    );
  };

  const hostsSubSketch = (product: string, id: string, direction: string) =>
    [...parents].some(
      ([key, parent]) => parent?.sketch === id && parent.direction === direction && key.startsWith(`${product}/`),
    );

  const forgetDrawingAfterReady = (product: string, host: NonNullable<SketchJson['parent']>) => {
    const progress = sketches.get(`${product}/${host.sketch}`);

    if (!progress?.drawsAfterReady) return;
    progress.steps = progress.steps.filter((step) => step !== `zeichnet ${host.direction}`);
    progress.drawsAfterReady = progress.steps.some((step) => step.startsWith(DRAWS_PREFIX));
  };

  const sketchOfTarget = (product: string, target: string | undefined) =>
    [...targets].find(([key, known]) => key.startsWith(`${product}/`) && known === target)?.[0];

  const changedSince = (dir: string, since: number): boolean =>
    readdirSync(dir, { withFileTypes: true }).some((entry) => {
      const path = join(dir, entry.name);

      return entry.isDirectory() ? changedSince(path, since) : statSync(path).mtimeMs > since;
    });

  const writtenBefore = (file: string, readyAt: string | undefined) =>
    !!readyAt && existsSync(file) && statSync(file).mtimeMs <= Date.parse(readyAt);

  const writtenByCreate = (file: string, sketchFile: string) => {
    const createdAt = readJson<StampedSketchJson>(sketchFile).createdAt;

    return !!createdAt && Math.floor(statSync(file).mtimeMs) <= Date.parse(createdAt);
  };

  const isUntouchedCopy = (product: string, area: string, id: string, direction: string) => {
    const sketchDir = join(options.designRoot, product, area, id);
    const sketchFile = join(sketchDir, 'sketch.json');
    if (!existsSync(sketchFile)) return false;
    const copyHash = readJson<SketchJson>(sketchFile).variantInfo?.[direction]?.copyHash;

    return copyHash !== undefined && partHashOf(join(sketchDir, direction)) === copyHash;
  };

  const isOwn = (file: string) => {
    const expected = ownWrites.get(file);

    if (expected === undefined || !existsSync(file)) return false;
    if (hashOf(readFileSync(file)) !== expected) return false;
    ownWrites.delete(file);

    return true;
  };

  return {
    /** Records the sketches present at start, so only later rounds count as started. */
    know(product: string, id: string, file: string) {
      const key = `${product}/${id}`;
      const json = readJson<StampedSketchJson>(file);

      const progress = progressOf(key);

      progress.rounds = json.rounds?.length ?? 1;
      progress.directions = directionsIn(json);
      progress.described = descriptionsIn(json);
      progress.mode = json.mode;
      progress.isReady = json.status === 'ready';
      progress.isChecking = json.status === 'checking';
      progress.readyAt = json.readyAt;
      targets.set(key, json.target);
      if (progress.isChecking) progress.steps = [COMPARING_STEP];
      parents.set(key, json.parent);
      if (json.parent) forgetDrawingAfterReady(product, json.parent);

      if (!progress.isReady || !json.readyAt) return;

      const since = Date.parse(json.readyAt);
      const sketchDir = join(file, '..');

      for (const direction of [...progress.directions].sort())
        if (
          !hostsSubSketch(product, id, direction) &&
          existsSync(join(sketchDir, direction)) &&
          changedSince(join(sketchDir, direction), since)
        ) {
          push(progress, `zeichnet ${direction}`, direction);
          progress.drawsAfterReady = true;
        }
    },

    /** Marks a write as the tool's own, so it draws no step. */
    own(file: string, content: string | Buffer) {
      ownWrites.set(file, hashOf(content));
    },

    async changed(file: string) {
      const [product, area, id, inner, ...rest] = relative(options.designRoot, file).split(sep);

      if (!existsSync(file)) {
        if (product && area === 'sketches' && id && !inner) {
          sketches.delete(`${product}/${id}`);
          targets.delete(`${product}/${id}`);
          parents.delete(`${product}/${id}`);
        }

        return;
      }

      if (!product || !area || !id) return;

      if (area === 'comments' && id.endsWith('.json') && !inner) {
        const note = readJson<NoteFile>(file);

        if (note.resolved?.by === 'user' && !closedByHand.has(file)) {
          closedByHand.add(file);
          const key = sketchOfTarget(product, note.sketch?.target);
          if (key && !progressOf(key).isReady) push(progressOf(key), WAITS_FOR_READY_STEP);

          return;
        }
        if (note.resolved || note.addressed?.by !== 'agent' || addressed.has(file)) return;
        addressed.add(file);

        const key = sketchOfTarget(product, note.sketch?.target);
        if (key) push(progressOf(key), 'baut Feedback ein');

        return;
      }

      if (area !== 'sketches' || !inner) return;

      lastActivity = Date.now();
      const key = `${product}/${id}`;
      const progress = progressOf(key);

      if (inner === 'sketch.json' && rest.length === 0) {
        const own = isOwn(file);
        const json = readJson<StampedSketchJson>(file);
        const rounds = json.rounds?.length ?? 1;
        const directions = directionsIn(json);
        const described = descriptionsIn(json);
        const known = progress.rounds > 0;

        targets.set(key, json.target);
        parents.set(key, json.parent);
        if (json.parent) forgetDrawingAfterReady(product, json.parent);

        if (known && json.parent && json.mode !== progress.mode) {
          progress.steps = [];
          if (own && json.mode === 'work-out' && json.status === 'in progress') push(progress, 'zeichnet a', 'a');
        }
        if (json.status === 'ready') {
          if (!progress.isReady || json.readyAt !== progress.readyAt) {
            progress.steps = [];
            progress.drawsAfterReady = false;
          }
        } else if (json.status === 'checking') {
          if (!progress.isChecking) {
            progress.steps = [COMPARING_STEP];
            progress.drawsAfterReady = false;
          }
        } else if (known && rounds > progress.rounds) push(progress, `startet Runde ${rounds}`);
        else if (known && own) {
          for (const direction of directions)
            if (!progress.directions.has(direction)) push(progress, `zeichnet ${direction}`, direction);
        } else if (!known && !own) {
          for (const direction of [...directions].sort())
            if (!described.has(direction) && !isUntouchedCopy(product, area, id, direction))
              push(progress, `zeichnet ${direction}`, direction);
        }

        if (known && json.status === 'in progress') forgetDescribedDrawings(progress, described);
        progress.rounds = rounds;
        progress.directions = directions;
        progress.described = described;
        progress.mode = json.mode;
        progress.isReady = json.status === 'ready';
        progress.isChecking = json.status === 'checking';
        progress.readyAt = json.readyAt;

        return;
      }

      if (!DIRECTION_KEY.test(inner) || rest.length === 0) return;

      const listed = progress.rounds === 0 || progress.directions.has(inner);
      let drew = false;

      if (
        listed &&
        existsSync(join(options.designRoot, product, area, id, 'sketch.json')) &&
        !isOwn(file) &&
        !isUntouchedCopy(product, area, id, inner) &&
        !(progress.isReady && hostsSubSketch(product, id, inner)) &&
        !(progress.isReady && writtenBefore(file, progress.readyAt))
      ) {
        push(progress, `zeichnet ${inner}`, inner);
        drew = true;
        if (progress.isReady) progress.drawsAfterReady = true;
      }

      const entry = join(options.designRoot, product, area, id, inner, 'direction.component.ts');

      if (
        drew &&
        file === entry &&
        !writtenByCreate(file, join(options.designRoot, product, area, id, 'sketch.json'))
      ) {
        if (progress.awaitingFile.delete(inner))
          progress.steps = progress.steps.filter((step) => step !== `zeichnet ${inner}`);
        else progress.written.add(inner);
      }

      const compiles = existsSync(entry) ? await options.compiles(entry) : true;

      if (!compiles) {
        if (!progress.red.has(inner)) bump(progress, inner);
        progress.red.add(inner);
        push(progress, `fixt Fehler in ${inner}`, inner);
      } else if (progress.red.delete(inner)) {
        bump(progress, inner);
      }
    },

    stateOf(product: string, id: string) {
      const progress = sketches.get(`${product}/${id}`);
      const steps = progress?.steps ?? [];

      return {
        steps: agentRuns(lastActivity) ? steps : steps.filter((step) => step === COMPARING_STEP),
        drawsAfterReady: progress?.drawsAfterReady ?? false,
        isRed: (direction: string) => progress?.red.has(direction) ?? false,
        revisionOf: (direction: string) => progress?.revisions.get(direction) ?? 0,
      };
    },

    /** Calls `onChange` when the agent session starts or stops running; returns the stop function. */
    watchSession(onChange: () => void, intervalMs = 2000) {
      let runs = agentRuns(lastActivity);
      const timer = setInterval(() => {
        const now = agentRuns(lastActivity);

        if (now === runs) return;
        runs = now;
        onChange();
      }, intervalMs);

      timer.unref();

      return () => clearInterval(timer);
    },
  };
};

export type SketchProgressTracker = ReturnType<typeof sketchProgress>;

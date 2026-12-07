import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync, watch, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  designRootOf,
  directionKeysOf,
  lastRoundOf,
  notesDirOf,
  openNotesOf,
  readJson,
  roundOf,
  sketchDirOf,
  subdirectories,
} from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

const help = `Usage: node sketch-agent.mjs <command> [--project <dir>]
The project defaults to the current directory.

  create --product <p> --sketch <id> --target <part> [--directions a,b,c]
  open [--product <p>]
  wait [--product <p>] [--timeout <seconds>]
  addressed --product <p> --sketch <id> (--note <id> | --round <r>)

1. Run create, then fill only template and styles in each direction.component.ts.
   The shells have et-button and et-input available. Use a unique template class
   to scope styles for each direction, including copies in later rounds.
2. Run wait in the background with completion notifications. It exits 0 for new work,
   or 2 on timeout. With no timeout, it waits until new work arrives.
3. Re-arm wait in the background after it returns, then run open to catch work
   that arrived between waits. Leave notes open while the user requests a new round.
4. Fill template and styles in the requested round's direction folders, then run
   addressed --round <r> to acknowledge the request and its notes. For feedback
   handled without a new round, edit the direction and use addressed --note <id>.

Next: run create for the part the user requested.`;

const commandOptions = {
  create: ['product', 'sketch', 'target', 'directions'],
  open: ['product'],
  wait: ['product', 'timeout'],
  addressed: ['product', 'sketch', 'note', 'round'],
};

const isFolderName = (value) => /^[\w.-]+$/u.test(value) && value !== '.' && value !== '..';

function requireName(option, value) {
  if (!value || !isFolderName(value)) throw new Error(`--${option} needs a folder name or ID.`);
}

function writeJson(file, value) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2) + '\n');
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function directionSource({ product, sketch, key }) {
  const selector = `et-variant-${product}-${sketch}-${key}`.replace(/[^a-z0-9-]/giu, '-').toLowerCase();

  return `import { Component, ViewEncapsulation } from '@angular/core';
import { ButtonComponent, InputComponent } from '@ethlete/components';

@Component({
  selector: '${selector}',
  template: \`\`,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent, InputComponent],
  styles: \`\`,
})
export default class DirectionComponent {}
`;
}

function createSketch({ designRoot, product, sketch, target, directions = 'a,b,c' }) {
  if (
    !target ||
    !target.split('/').every((segment) => segment.split('@').every((name) => name && isFolderName(name)))
  ) {
    throw new Error('--target needs a relative part path such as elements/header.');
  }

  const keys = directions.split(',');
  if (new Set(keys).size !== keys.length || keys.some((key) => !/^[a-z]$/u.test(key))) {
    throw new Error('--directions needs distinct lowercase letters separated by commas.');
  }

  const sketchDir = sketchDirOf(designRoot, product, sketch);
  mkdirSync(dirname(sketchDir), { recursive: true });
  try {
    mkdirSync(sketchDir);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Sketch ${product}/${sketch} already exists.`, { cause: error });
    throw error;
  }

  try {
    for (const key of keys) {
      const dir = join(sketchDir, key);
      mkdirSync(dir);
      writeFileSync(join(dir, DIRECTION_ENTRY), directionSource({ product, sketch, key }));
    }

    writeJson(join(sketchDir, 'sketch.json'), {
      target,
      status: 'in progress',
      createdAt: new Date().toISOString(),
      rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
      variantInfo: Object.fromEntries(keys.map((key) => [key, { round: 'r1', note: '' }])),
    });
  } catch (error) {
    rmSync(sketchDir, { recursive: true, force: true });
    throw error;
  }

  console.log(`Created ${product}/${sketch} r1 for ${target}.`);
  console.log(`Next: fill ${keys.join('/')} template and styles in ${sketchDir}, then run wait in the background.`);
}

function openWork({ designRoot, product }) {
  const work = new Map();

  for (const name of product ? [product] : subdirectories(designRoot)) {
    for (const sketch of subdirectories(join(designRoot, name, 'sketches'))) {
      const dir = sketchDirOf(designRoot, name, sketch);
      const file = join(dir, 'sketch.json');
      if (!existsSync(file)) continue;

      const json = readJson(file);
      const label = `${name}/${sketch}`;
      const request = json.roundRequest;
      if (request) {
        const round = lastRoundOf(json);
        const keys = directionKeysOf(dir, json).filter((key) => roundOf(json, key) === round);
        work.set(
          `round ${label} ${round} ${request.requestedAt}`,
          `Round request ${label} ${round} directions ${keys.join(',')} notes ${request.comments.join(',')}`,
        );
      }

      for (const { id, note } of openNotesOf(designRoot, name, json)) {
        const direction = note.sketch?.round ? '-' : (note.sketch?.variant ?? '-');
        const round = note.sketch?.round ?? roundOf(json, direction);
        work.set(
          `note ${label} ${id}`,
          `Note ${label} ${round} ${id} direction ${direction} ${JSON.stringify(note.text)}`,
        );
      }
    }
  }

  return work;
}

function waitForWork(options) {
  const timeout = options.timeout === undefined ? undefined : Number(options.timeout) * 1000;
  if (timeout !== undefined && !(timeout >= 1 && timeout <= 2_147_483_647)) {
    throw new Error('--timeout needs a positive number of seconds within the timer range.');
  }

  const existing = openWork(options);
  return new Promise((resolveWait, reject) => {
    const watcher = watch(options.designRoot, { recursive: true }, check);
    const timer = timeout === undefined ? undefined : setTimeout(() => finish([]), timeout);
    watcher.on('error', (error) => finish([], error));
    console.log('Waiting for new round requests or notes.');
    check();

    function finish(lines, error) {
      clearTimeout(timer);
      watcher.close();
      if (error) reject(error);
      else resolveWait(lines);
    }

    function check() {
      try {
        const lines = [...openWork(options)].filter(([id]) => !existing.has(id)).map(([, line]) => line);
        if (lines.length) finish(lines);
      } catch (error) {
        // The server writes JSON in place. The next filesystem event can see the completed write.
        if (!(error instanceof SyntaxError) && error.code !== 'ENOENT') finish([], error);
      }
    }
  });
}

function markAddressed({ designRoot, product, sketch, note, round }) {
  if ((note === undefined) === (round === undefined)) throw new Error('Provide exactly one of --note or --round.');

  const label = `${product}/${sketch}`;
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  if (!existsSync(file)) throw new Error(`Sketch ${label} does not exist.`);

  const json = readJson(file);
  const { roundRequest } = json;
  if (round !== undefined && (!roundRequest || lastRoundOf(json) !== round)) {
    throw new Error(`No open round request for ${label} ${round}.`);
  }

  const ids = round === undefined ? [note] : roundRequest.comments;
  const notes = openNotesOf(designRoot, product, json).filter(({ id }) => ids.includes(id));
  if (note !== undefined && !notes.length) throw new Error(`No open note ${note} for ${label}.`);

  const addressedAt = new Date().toISOString();
  for (const { id, note: entry } of notes) {
    const addressed =
      round === undefined
        ? { by: 'agent', reason: 'note', addressedAt }
        : { by: 'agent', reason: 'round', addressedAt, round };
    writeJson(join(notesDirOf(designRoot, product), `${id}.json`), { ...entry, addressed });
  }

  if (round !== undefined) {
    const current = readJson(file);
    if (current.roundRequest?.requestedAt === roundRequest.requestedAt && lastRoundOf(current) === round) {
      delete current.roundRequest;
      writeJson(file, current);
    }
  }

  console.log(`Addressed ${label} ${round === undefined ? `note ${note}` : `round ${round}`}.`);
  console.log('Next: keep wait running in the background, then use open to check for pending work.');
}

async function main([command, ...args]) {
  if (!command || command === '--help' || args.includes('--help')) {
    console.log(help);
    return;
  }
  if (!Object.hasOwn(commandOptions, command)) throw new Error(`Unknown command ${command}.`);

  const { values } = parseArgs({
    args,
    options: Object.fromEntries(['project', ...commandOptions[command]].map((name) => [name, { type: 'string' }])),
  });
  const options = { ...values, designRoot: designRootOf(resolve(values.project ?? process.cwd())) };

  if (command === 'create' || command === 'addressed' || values.product !== undefined) {
    requireName('product', values.product);
  }
  if (command === 'create' || command === 'addressed') requireName('sketch', values.sketch);

  switch (command) {
    case 'create':
      createSketch(options);
      break;
    case 'open': {
      const lines = [...openWork(options).values()];
      for (const line of lines) console.log(line);
      if (!lines.length) console.log('No open round requests or notes.');
      console.log('Next: use the open work above and keep wait running in the background.');
      break;
    }
    case 'wait': {
      const lines = await waitForWork(options);
      for (const line of lines) console.log(line);
      if (!lines.length) {
        console.log('Timed out waiting for new work.');
        process.exitCode = 2;
      }
      console.log('Next: re-arm wait in the background, then run open for pending work.');
      break;
    }
    case 'addressed':
      markAddressed(options);
      break;
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  console.error('Next: run with --help to check the command.');
  process.exitCode = 1;
}

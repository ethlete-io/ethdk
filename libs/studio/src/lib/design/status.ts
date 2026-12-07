import { CALL_STATES } from './usage-lines';
import { writeDesignFile } from './system/design-file';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { statusPath } from './call-status-path';
import { callsRootOf, readConfig } from './design-config';
import { listComments } from './system/comments/comment';
import { productDirOf } from './system/product';
import { pushStatusLines, pushStatusOf } from './push-status';
import { subSketchDiscardOf } from './system/sketch/discard-records';
import { oneProductOf } from './system/sketch/cli-args';
import { staleSketchBasesOf } from './system/sketch/stale-base';
import { uncommittedLinesOf } from './uncommitted-state';

export { CALL_STATES };

export type CallState = (typeof CALL_STATES)[number];

export type CallStatus = {
  state: CallState;
  updatedAt: string;
  message?: string;
};

const MESSAGE_LIMIT = 400;

/** Records the state a call is in, for Ethlete Studio to show. */
export const writeStatus = (options: { checkout: string; slug: string; state: CallState; message?: string }) => {
  const { checkout, slug, state, message } = options;
  const path = statusPath({ checkout, slug });
  const status: CallStatus = {
    state,
    updatedAt: new Date().toISOString(),
    ...(message ? { message: message.slice(0, MESSAGE_LIMIT) } : {}),
  };

  mkdirSync(join(path, '..'), { recursive: true });
  writeDesignFile(path, JSON.stringify(status));
};

/** Remembers a call's status as it is now, and answers with the function that puts it back. */
export const holdStatus = (options: { checkout: string; slug: string }) => {
  const path = statusPath(options);
  const held = existsSync(path) ? readFileSync(path, 'utf8') : null;

  return () => {
    if (held === null) {
      rmSync(path, { force: true });
    } else {
      writeDesignFile(path, held);
    }
  };
};

/** One SKETCH-BASE-STALE line per open or ready sketch, in every product of the checkout, whose base changed since it was drawn or rebased. */
export const staleSketchLinesOf = (options: { target: string; invocation: string }) => {
  const { target, invocation } = options;
  const config = readConfig(target);

  return Object.keys(config?.products ?? {}).flatMap((name) => {
    const product = config ? oneProductOf({ target, config, asked: name }) : null;

    return product && typeof product !== 'string'
      ? staleSketchBasesOf({ product, invocation }).map(({ line }) => line)
      : [];
  });
};

/** One DISCARDED line per open comment that records the discard of a sub-sketch, with the user's reason and the next step. */
export const discardLinesOf = (target: string) => {
  const products = Object.keys(readConfig(target)?.products ?? {});

  return products.flatMap((product) =>
    listComments({ productDir: productDirOf({ target, product }), product }).comments.flatMap((comment) => {
      if (!comment.discarded || !comment.sketch) return [];

      const key = comment.discarded.replace(/^[^:]+:/u, '');
      const record = products
        .map((name) =>
          subSketchDiscardOf({
            productDir: productDirOf({ target, product: name }),
            target: key,
            parent: comment.sketch?.target ?? '',
          }),
        )
        .find((found) => found !== undefined);
      const text = record ? `${comment.discarded} was discarded: ${record.reason}\n${record.next ?? ''}` : comment.text;

      return [
        `DISCARDED ${product} ${comment.sketch.target}: sub-sketch ${comment.discarded} - ${text.replace(/\n(?!- )/gu, ' ')}`,
      ];
    }),
  );
};

const isState = (value: string | undefined): value is CallState => CALL_STATES.includes(value as CallState);

/**
 * `et design status` shows the unpushed commits, the CI state, each sketch whose base is stale, and each uncommitted
 * ready mark and untracked or leftover sketch folder (`uncommittedLinesOf`); `--stale` shows only
 * the stale sketches, without git or `gh`. `--recheck` renders ready sketches with changed embedded parts. With a slug
 * and a state it records a call's state by hand.
 */
export const designStatus = (options: { target: string; argv: string[]; invocation: string }) => {
  const { target, argv, invocation } = options;

  if (argv[0] === '--recheck' && (argv.length === 1 || (argv.length === 3 && argv[1] === '--product')))
    return import('./system/sketch/recheck-ready-base.js').then(({ recheckReadyBases }) =>
      recheckReadyBases({ target, invocation, name: argv[2] }),
    );

  const json = argv.includes('--json');
  const staleOnly = argv.includes('--stale');
  const [slug, state] = argv.filter((arg) => arg !== '--json' && arg !== '--stale');

  if (!slug && !state) {
    const stale = staleSketchLinesOf({ target, invocation });

    if (staleOnly) {
      if (json) console.log(JSON.stringify({ stale }));
      else if (stale.length > 0) console.log(stale.join('\n'));

      return 0;
    }

    const push = pushStatusOf(target);
    const discarded = discardLinesOf(target);

    if (push === null) {
      console.error('NO GIT RANGE - the checkout has no commits to compare.');
      if (stale.length > 0 || discarded.length > 0) console.log([...stale, ...discarded].join('\n'));

      return 1;
    }

    const uncommitted = uncommittedLinesOf(target);

    console.log(
      json
        ? JSON.stringify({ push, stale, uncommitted, ...(discarded.length > 0 ? { discarded } : {}) })
        : [...pushStatusLines(push), ...stale, ...uncommitted, ...discarded].join('\n'),
    );

    return 0;
  }

  if (!slug || !isState(state)) {
    console.error(
      `usage: ${invocation} status [--stale | --recheck [--product <name>]] | <slug> <${CALL_STATES.join('|')}>`,
    );

    return 2;
  }

  if (!existsSync(join(callsRootOf(target), ...slug.split('/')))) {
    console.error(`NO CALL "${slug}" - pass the folder's path under .ethlete/design/calls.`);

    return 1;
  }

  writeStatus({ checkout: target, slug, state });
  console.log(`${slug} is ${state}`);

  return 0;
};

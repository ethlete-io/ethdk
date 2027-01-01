import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { markForRounds, roundKindOf } from '../src/app/explorer-tree.ts';
import { canvasOf, returnedRoundRowOf } from '../src/app/shell-canvas.ts';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';

for (const product of PICKS)
  test(`${product.name}: returning reveals the new page round while a new-section round is already open`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-v3-return-round-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const folder = join(root, product.name);
    const other = PICKS.find((one) => one !== product);
    const away = join(root, other.name);
    await writeSectionPick(folder, product);
    await writeSectionPick(away, other);
    for (const path of [folder, away]) {
      await mkdir(join(path, 'start'), { recursive: true });
      await cp(new URL('./fixtures/direction-glass.json', import.meta.url), join(path, 'start/direction.json'));
    }
    const pageRound = join(folder, 'pages/start/layouts-round-1');
    const nextRound = join(folder, 'pages/start/layouts-round-2');
    await rm(pageRound, { recursive: true });

    const step = 'startseite';
    const seenByPage = new Map();
    let previous;
    const visit = async (path, key) => {
      const state = await startStateOf(path);
      const scope = { key, pageId: state.pageId ?? 'start' };
      const rounds = [
        ...state.layoutRounds.map(({ number }) => ({ kind: 'page', targetId: scope.pageId, number })),
        ...state.sectionRounds.map((round) => ({
          kind: roundKindOf(round),
          targetId: round.section,
          number: round.number,
        })),
      ];
      const source = { scope, step, rounds, renamesBefore: 0 };
      previous = { source, value: markForRounds({ ...source, seenByPage }, previous) };

      return { state, returnedTo: previous.value.returnedTo };
    };

    await visit(folder, product.name);
    await visit(away, other.name);
    await cp(
      new URL(`./fixtures/split-pages/${product.name}/pages/start/layouts-round-1`, import.meta.url),
      nextRound,
      {
        recursive: true,
      },
    );
    const { state, returnedTo } = await visit(folder, product.name);
    assert.deepEqual(returnedTo, { kind: 'page', targetId: 'start', number: 2 });
    const { rounds } = canvasOf(state, { step, roundSection: null, roundComponent: null, askedAt: null });
    assert.deepEqual(
      rounds.map(({ kind, number }) => [kind, number]),
      [
        [undefined, 2],
        ['new', 1],
      ],
    );
    assert.equal(returnedRoundRowOf(rounds, returnedTo), 'round-2');

    await visit(away, other.name);
    assert.equal((await visit(folder, product.name)).returnedTo, null);
  });

import './agent-free-path.mjs';
import { chatLogPathOf, readChatLog } from '../chat-log.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOGO_PICK, announcements, lastStart, studioWith, until } from './fan-out-studio.mjs';

export const draftOf = (body) => `<main data-section="regal"><h1>Pille</h1>${body}</main>\n`;

/** Runs a round in which `pille` hands over `drafts` turn by turn, and returns its turns, the pages of it that were rendered and the page it ends with. */
export const lookedRoundOf = async (
  drafts,
  {
    findingsOf = () => [],
    answers = 5,
    workerTimeoutMs,
    classes = null,
    data = null,
    shots = true,
    whileDrawing = () => undefined,
  } = {},
) => {
  const rendered = [];
  const studio = await studioWith({
    workerTimeoutMs,
    renderCheck: async (state, _round, variantId, { shotDir }) => {
      const { html } = state.layoutRounds[0].variants.find(({ id }) => id === variantId).page.free;
      if (variantId === 'pille') rendered.push(html);
      const path = join(shotDir, `${variantId}-desktop.png`);
      await writeFile(path, html);

      return {
        frames: [],
        findings: variantId === 'pille' ? findingsOf(html) : [],
        shots: shots ? [{ device: 'desktop', width: 1280, height: 2400, path }] : [],
      };
    },
  });
  try {
    await writeFile(join(studio.dir, 'drafts.json'), JSON.stringify({ pille: drafts }));
    if (classes) await writeFile(join(studio.dir, 'classes.json'), JSON.stringify({ pille: classes }));
    if (data) await writeFile(join(studio.dir, 'data.json'), JSON.stringify({ pille: data }));
    await studio.call('product:watch', studio.request);
    await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
    const gates = ['kopfleiste', 'pille', 'seitenleiste'].flatMap((id) =>
      Array.from({ length: id === 'pille' ? answers : 5 }, (_, n) => `${id}-${n + 1}`),
    );
    await Promise.all(['parent-1', ...gates].map((gate) => studio.open(gate)));
    await whileDrawing(studio);
    await until(() => announcements(studio.events).length === 1, 'the announcement');
    assert.ok(
      lastStart(studio.events).layoutRounds[0].variants.every(({ inWork }) => !inWork),
      'the round opens',
    );

    return {
      turns: (await studio.turns()).filter(({ variant }) => variant === 'pille').map(({ text }) => text),
      rendered,
      errors: studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
      kept: (await readChatLog(chatLogPathOf(join(studio.roundDir, '../../..'))))
        .filter(({ kind }) => kind === 'error')
        .map(({ text }) => text),
      final: await readFile(join(studio.roundDir, 'pille.html'), 'utf8'),
      finalClass: await readFile(join(studio.roundDir, 'pille.component.ts'), 'utf8'),
    };
  } finally {
    await studio.close();
  }
};

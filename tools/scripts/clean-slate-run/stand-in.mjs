#!/usr/bin/env node
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const runDir = dirname(new URL(import.meta.url).pathname);
const { port, product, project, startedAt } = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
const productDir = join(project, '.ethlete/design', product);
const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const listOf = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

const picturesOf = (sketch) => {
  const root = join(tmpdir(), 'studio-v2-pictures');
  const since = Date.parse(startedAt);
  return listOf(root)
    .flatMap((folder) =>
      listOf(join(root, folder))
        .filter((name) => name.startsWith(`${product}-${sketch}`) && name.endsWith('.png'))
        .map((name) => join(root, folder, name)),
    )
    .filter((file) => statSync(file).mtimeMs >= since)
    .sort((first, second) => statSync(second).mtimeMs - statSync(first).mtimeMs)
    .slice(0, 4);
};

const status = () => {
  const lines = [];
  for (const sketch of listOf(join(productDir, 'sketches'))) {
    const json = readJson(join(productDir, 'sketches', sketch, 'sketch.json'), null);
    if (!json) continue;
    const picked = json.direction?.variant ? `, picked ${json.direction.variant}` : '';
    const waits =
      json.status === 'checking'
        ? json.recheck?.adaptedAt
          ? ', adapted: waits on seen (Gesehen, wieder bereit)'
          : ', waits on the agent adapting it'
        : '';
    lines.push(
      `sketch ${sketch}: ${json.target}, status ${json.status}${picked}${waits}${json.mode ? `, mode ${json.mode}` : ''}`,
    );
    if (json.brief) lines.push(`  brief: ${json.brief}`);
    const last = json.rounds?.at(-1)?.key;
    for (const [key, info] of Object.entries(json.variantInfo ?? {}))
      if (info.round === last)
        lines.push(`  ${key}: ${info.description ?? '(no description)'}${info.cost ? ` | cost: ${info.cost}` : ''}`);
    for (const picture of picturesOf(sketch)) lines.push(`  picture: ${picture}`);
  }
  if (!lines.length) lines.push('no open sketch');
  const merged = Object.entries(readJson(join(productDir, 'merged.json'), {}));
  lines.push(`merged: ${merged.map(([part, entry]) => `${part} (${entry.variant ?? '?'})`).join(', ') || 'nothing'}`);
  for (const name of listOf(join(productDir, 'comments'))) {
    const comment = readJson(join(productDir, 'comments', name), {});
    lines.push(`note ${name.replace(/\.json$/u, '')} on ${comment.part ?? comment.sketch ?? '?'}: ${comment.text}`);
  }
  return lines.join('\n');
};

const post = async (route, body) => {
  const response = await fetch(`http://127.0.0.1:${port}${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ product, ...body }),
  });
  const json = await response.json().catch(() => ({ ok: false, reason: `HTTP ${response.status}` }));
  return { ok: response.ok && json.ok !== false, reason: json.reason, hints: json.hints };
};

const ACTIONS = {
  pick: ([sketch, direction]) => post('/api/pick', { sketch, direction }),
  merge: ([sketch]) => post('/api/merge', { sketch }),
  seen: ([sketch]) => post('/api/adaptation-seen', { sketch }),
  note: ([sketch, on, text]) =>
    post('/api/note', { sketch, text, ...(/^r\d+$/u.test(on ?? '') ? { round: on } : { direction: on }) }),
  'part-note': ([part, text]) => post('/api/part-note', { part, text }),
  discard: ([sketch, reason]) => post('/api/discard', { sketch, reason }),
  request: async ([part, text]) =>
    /^[a-z]+\/[\w-]+$/u.test(part ?? '') && text?.trim()
      ? { ok: true }
      : { ok: false, reason: 'request needs <layer>/<name> and the change as text' },
};

const [command, ...args] = process.argv.slice(2);
if (command === 'status') console.log(status());
else if (ACTIONS[command]) {
  const target =
    command === 'merge' ? readJson(join(productDir, 'sketches', args[0] ?? '', 'sketch.json'), {}).target : undefined;
  const result = await ACTIONS[command](args).catch((error) => ({ ok: false, reason: String(error) }));
  appendFileSync(
    join(runDir, 'actions.jsonl'),
    `${JSON.stringify({ at: new Date().toISOString(), command, args, target, ...result })}\n`,
  );
  console.log(
    result.ok ? `ok${result.hints?.length ? `\n${result.hints.join('\n')}` : ''}` : `refused: ${result.reason}`,
  );
  process.exit(result.ok ? 0 : 1);
} else {
  console.error(
    'usage: stand-in.mjs status | pick <sketch> <direction> | merge <sketch> | seen <sketch> | note <sketch> <direction|rN> <text> | part-note <layer/name> <text> | discard <sketch> <reason> | request <layer/name> <change>',
  );
  process.exit(2);
}

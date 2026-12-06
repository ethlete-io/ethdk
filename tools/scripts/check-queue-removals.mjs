import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROW_ID = /^(?:\| |Geparkt: )(B\d+[a-z]?(?:\/B\d+)?)(?= \||\s|$)/;

const idsOf = (diff, sign) =>
  diff
    .split('\n')
    .filter((line) => line.startsWith(sign) && !line.startsWith(`${sign}${sign}${sign}`))
    .map((line) => ROW_ID.exec(line.slice(1))?.[1])
    .filter(Boolean);

export const removedIds = (diff) => {
  const added = new Set(idsOf(diff, '+'));
  return [...new Set(idsOf(diff, '-'))].filter((id) => !added.has(id));
};

export const namesId = (message, id) =>
  id.match(/B\d+/g).some((part) => new RegExp(`\\b${part}[a-z]?\\b`).test(message));

export const queueRemovalCheck = (message, diff) => {
  const unnamed = removedIds(diff).filter((id) => !namesId(message, id));
  return { ok: unnamed.length === 0, unnamed };
};

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

export const auditQueueHistory = (since) => {
  const log = git(
    'log',
    ...(since ? [`--since=${since}`] : []),
    '--reverse',
    '--format=%x01%h%x02%ad%x02%B%x03',
    '--date=short',
    '-p',
    '-U0',
    '--',
    'plans/QUEUE.md',
  );
  const found = [];
  for (const chunk of log.split('\x01').filter(Boolean)) {
    const [head, ...rest] = chunk.split('\x03');
    const [hash, date, message] = head.split('\x02');
    const diff = rest.join('\x03');
    const { unnamed } = queueRemovalCheck(message, diff);
    for (const id of unnamed) found.push({ id, hash, date, subject: message.split('\n')[0] });
  }
  return found;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv[2] === '--audit') {
    const found = auditQueueHistory(process.argv[3]);
    for (const { id, hash, date, subject } of found) {
      const later = git('log', '--format=%h %s', '-E', '--grep', `${id.match(/B\d+/)[0]}\\b`, '-n', '2').trim();
      process.stdout.write(
        `${id}\t${date} ${hash} ${subject}\n    naming it: ${later.replace(/\n/g, ' | ').slice(0, 200)}\n`,
      );
    }
    process.stdout.write(`${found.length} removal(s) without the ID in the commit message\n`);
  } else {
    const message = readFileSync(process.argv[2], 'utf8');
    const diff = git('diff', '--cached', '-U0', '--', 'plans/QUEUE.md');
    const { ok, unnamed } = queueRemovalCheck(message, diff);
    if (!ok) {
      process.stderr.write(
        `This commit removes plans/QUEUE.md rows its message does not name:\n${unnamed.map((id) => `  ${id}`).join('\n')}\n` +
          'Name each ID in the commit message, or keep the row.\n',
      );
      process.exit(1);
    }
  }
}

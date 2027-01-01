import { basename, resolve } from 'node:path';

export default async function* fileSeconds(events) {
  const lines = [];
  for await (const { type, data } of events) {
    // `test:summary` leaves out the top level of a file and is missing for a killed one; the entry named like the file has both.
    if (type !== 'test:complete' || data.nesting !== 0 || resolve(data.name) !== data.file) continue;
    lines.push(`file-seconds "${basename(data.file)}": ${Math.ceil(data.details.duration_ms / 1000)},\n`);
  }
  yield lines.sort().join('');
}

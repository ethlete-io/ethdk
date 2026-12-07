import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { writeDesignJsonFile } from '../design-file';

export type DiscardRecord = {
  targets: string[];
  reason: string;
  parent?: string;
  next?: string;
};

const fileOf = (productDir: string) => resolve(productDir, 'discards.json');

const readAll = (productDir: string): DiscardRecord[] => {
  const file = fileOf(productDir);

  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as DiscardRecord[]) : [];
};

/** Keeps the reason of a discarded sketch so a later agent on the same part sees it. */
export const recordDiscard = (options: { productDir: string; record: DiscardRecord }) =>
  writeDesignJsonFile({ file: fileOf(options.productDir), value: [...readAll(options.productDir), options.record] });

/** Drops the records of every part in `keys`; answers the file when it changed, so a merge commit can hold it. */
export const clearDiscardsOf = (options: { productDir: string; keys: string[] }) => {
  const all = readAll(options.productDir);
  const kept = all.filter((record) => !record.targets.some((target) => options.keys.includes(target)));

  if (kept.length === all.length) return null;

  writeDesignJsonFile({ file: fileOf(options.productDir), value: kept });

  return fileOf(options.productDir);
};

/** The records of earlier discards of the part `key` (`layer/name`) in one product, oldest first. */
export const discardRecordsOf = (options: { productDir: string; key: string }) =>
  readAll(options.productDir).filter((record) => record.targets.includes(options.key));

const parentKeyOf = (parent: string) => parent.slice(parent.indexOf(':') + 1);

/** The agent-facing lines for the earlier discards of the parts `keys` and of the sub-sketches discarded under them: the reason and, for a sub-sketch, the next step. */
export const discardLinesFor = (options: { productDir: string; keys: string[] }) => {
  const all = readAll(options.productDir);
  const records = all.filter(
    (record) =>
      record.targets.some((target) => options.keys.includes(target)) ||
      (record.parent !== undefined && options.keys.includes(parentKeyOf(record.parent))),
  );

  return records.map(
    (record) =>
      `earlier discard of ${
        record.targets.find((target) => options.keys.includes(target)) ?? record.targets.join(', ')
      }: ${record.reason}${record.next ? `\n${record.next}` : ''}`,
  );
};

/** The record of the discard of sub-sketch `target` made under `parent`, if any. */
export const subSketchDiscardOf = (options: { productDir: string; target: string; parent: string }) =>
  readAll(options.productDir)
    .filter((record) => record.parent === options.parent && record.targets.includes(options.target))
    .pop();

import { resolve } from 'path';
import { FileHashes, isOptionalFileHashes } from './design-hash';
import { readStampText } from './stamp-files';

export const IMPLEMENTED_FILE = 'implemented.json';

/**
 * The design hash a part was last implemented at, when, the props hash of each state it had then, and the hash of
 * each repository file its app component reached.
 */
export type PartImplemented = {
  hash: string;
  at: string;
  states: Record<string, string>;
  files: FileHashes;
  app: FileHashes;
};

/** An implemented record stored before file lists or app hashes, which reads as no record until an upgrade adds them. */
export type LegacyImplemented = Omit<PartImplemented, 'files' | 'app'> & { files?: FileHashes; app?: FileHashes };

export const implementedFileOf = (dir: string) => resolve(dir, IMPLEMENTED_FILE);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const isRecordShape = (value: unknown): value is LegacyImplemented =>
  isRecord(value) &&
  typeof value['hash'] === 'string' &&
  typeof value['at'] === 'string' &&
  isRecord(value['states']) &&
  Object.values(value['states']).every((hash) => typeof hash === 'string') &&
  isOptionalFileHashes(value['files']) &&
  isOptionalFileHashes(value['app']);

const isImplemented = (value: unknown): value is PartImplemented =>
  isRecordShape(value) && value.files !== undefined && value.app !== undefined;

const isLegacyImplemented = (value: unknown): value is LegacyImplemented =>
  isRecordShape(value) && !isImplemented(value);

const implementedEntriesOf = <T>(dir: string, keep: (value: unknown) => value is T): Record<string, T> => {
  const text = readStampText(implementedFileOf(dir));

  if (text === null) return {};

  try {
    const parsed: unknown = JSON.parse(text);

    return isRecord(parsed)
      ? Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, T] => keep(entry[1])))
      : {};
  } catch {
    return {};
  }
};

export const readImplemented = (dir: string) => implementedEntriesOf(dir, isImplemented);

export const readLegacyImplemented = (dir: string) => implementedEntriesOf(dir, isLegacyImplemented);

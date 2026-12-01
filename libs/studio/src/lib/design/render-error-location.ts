import { SourceMap } from 'node:module';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

type FrameSourceMap = {
  file?: string;
  version: number;
  names: string[];
  mappings: string;
  sources: (string | null)[];
};

const stackFramesOf = (stack: string) =>
  stack.split('\n').flatMap((line) => {
    const frame =
      /^\s*at (?:async )?(?:.* \()?(.+):(\d+):(\d+)\)?$/u.exec(line) ??
      /^[^@]*@(https?:\/\/.+):(\d+):(\d+)$/u.exec(line);

    return frame?.[1] ? [{ source: frame[1], line: Number(frame[2]), column: Number(frame[3]) }] : [];
  });

const projectFileOf = (target: string, file: string) => {
  if (!isAbsolute(file)) return undefined;

  const path = relative(target, file);
  const segments = path.split(sep);

  return path && !isAbsolute(path) && segments[0] !== '..' && !segments.includes('node_modules')
    ? segments.join('/')
    : undefined;
};

const filePathOf = (source: string) =>
  source.startsWith('file:') ? fileURLToPath(source) : (source.split('?')[0] ?? source);

export const renderErrorLocationOf = (target: string, stack: string) => {
  for (const frame of stackFramesOf(stack)) {
    const file = projectFileOf(target, filePathOf(frame.source));

    if (file) return `${file}:${frame.line}`;
  }

  return undefined;
};

export const browserRenderErrorLocationOf = async ({
  target,
  stack,
  mapOf,
}: {
  target: string;
  stack: string;
  mapOf: (url: string) => Promise<FrameSourceMap | undefined>;
}) => {
  for (const frame of stackFramesOf(stack)) {
    const url = URL.canParse(frame.source) ? new URL(frame.source) : null;

    if (!url?.pathname.startsWith('/@fs/')) continue;

    const path = decodeURIComponent(url.pathname.slice('/@fs'.length)).replace(/^\/(?=[a-z]:\/)/iu, '');
    const file = projectFileOf(target, path);

    if (!file) continue;

    const map = await mapOf(url.pathname + url.search);

    if (map) {
      const sourceMap = new SourceMap({
        ...map,
        file: map.file ?? path,
        sourceRoot: '',
        sources: map.sources.map((source) => source ?? ''),
        sourcesContent: [],
      });
      const origin = sourceMap.findOrigin(frame.line, frame.column);

      if ('fileName' in origin) {
        const source = projectFileOf(target, resolve(dirname(path), filePathOf(origin.fileName)));

        if (source) return `${source}:${origin.lineNumber}`;
        continue;
      }
    }

    return `${file}:${frame.line}`;
  }

  return undefined;
};

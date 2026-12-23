import type { EngineInterface, Register } from 'claude-code';

import { briefPathsIn, framePage, pagesMentionedBy, parseConfig } from './pages';
import type { TopicConfig } from './pages';

const CONFIG_FILE = '.claude/topic-pages.json';

const report = ($: EngineInterface, message: string) => $.ui.log(`${$.plugin.name}: ${message}`);

async function readConfig($: EngineInterface, root: string): Promise<TopicConfig | undefined> {
  const path = `${root}/${CONFIG_FILE}`;
  if (!(await $.fs.exists(path))) return undefined;
  return parseConfig(await $.fs.read(path));
}

async function framedPages($: EngineInterface, root: string, paths: string[]) {
  const framed: { path: string; text: string }[] = [];
  for (const path of paths) {
    try {
      framed.push({ path, text: framePage(path, await $.fs.read(`${root}/${path}`)) });
    } catch {
      await report($, `cannot read ${path}, going on without it`);
    }
  }
  return framed;
}

export const register: Register = (on) => {
  on('agent.spawn', async ($, e, next) => {
    let extra = '';
    try {
      // A fork already holds its parent's context, and a resume ignores a changed prompt.
      const root = !e.fork && !e.resume ? await $.session.root() : undefined;
      const config = root ? await readConfig($, root) : undefined;
      if (root && config) {
        const briefs = await Promise.all(
          briefPathsIn(e.prompt, config.briefFolders).map((path) =>
            $.fs.read(path.startsWith('/') ? path : `${root}/${path}`).catch(() => ''),
          ),
        );
        const paths = pagesMentionedBy([e.prompt, ...briefs], config).map((page) => page.page);
        extra = (await framedPages($, root, paths)).map((page) => `\n\n${page.text}`).join('');
      }
    } catch (error) {
      await report($, `skipped: ${String(error)}`);
    }
    return next(extra ? { ...e, prompt: `${e.prompt}${extra}` } : e);
  });
};

import { briefPathsIn, framePage, pagesMentionedBy, parseConfig } from './pages';
const CONFIG_FILE = '.claude/topic-pages.json';
const sessionPages = new Set();
const report = ($, message) => $.ui.log(`${$.plugin.name}: ${message}`);
async function readConfig($, root) {
    const path = `${root}/${CONFIG_FILE}`;
    if (!(await $.fs.exists(path)))
        return undefined;
    return parseConfig(await $.fs.read(path));
}
async function framedPages($, root, paths) {
    const framed = [];
    for (const path of paths) {
        try {
            framed.push({ path, text: framePage(path, await $.fs.read(`${root}/${path}`)) });
        }
        catch {
            await report($, `cannot read ${path}, going on without it`);
        }
    }
    return framed;
}
const storeKey = async ($) => `session:${await $.session.id()}`;
async function rememberPages($, paths) {
    for (const path of paths)
        sessionPages.add(path);
    await $.store.set(await storeKey($), [...sessionPages]);
}
async function recalledPages($) {
    const stored = await $.store.get(await storeKey($));
    return [...new Set([...sessionPages, ...(Array.isArray(stored) ? stored : [])])];
}
export const register = (on) => {
    on('skill.prompt', async ($, e, next) => {
        let extra = '';
        try {
            const root = await $.session.root();
            const config = await readConfig($, root);
            const paths = config?.pages.filter((page) => page.skills.includes(e.skill)).map((page) => page.page) ?? [];
            if (paths.length > 0) {
                await rememberPages($, paths);
                extra = (await framedPages($, root, paths)).map((page) => `\n\n${page.text}`).join('');
            }
        }
        catch (error) {
            await report($, `skipped: ${String(error)}`);
        }
        return next(extra ? { ...e, text: `${e.text}${extra}` } : e);
    });
    on('prompt.context', async ($, e, next) => {
        let blocks = e.blocks;
        try {
            const paths = await recalledPages($);
            if (paths.length > 0) {
                const pages = await framedPages($, await $.session.root(), paths);
                blocks = [...blocks, ...pages.map((page) => ({ name: `topicPage:${page.path}`, text: page.text }))];
            }
        }
        catch (error) {
            await report($, `skipped: ${String(error)}`);
        }
        return next({ ...e, blocks });
    });
    on('agent.spawn', async ($, e, next) => {
        let extra = '';
        try {
            // A fork already holds its parent's context, and a resume ignores a changed prompt.
            const root = !e.fork && !e.resume ? await $.session.root() : undefined;
            const config = root ? await readConfig($, root) : undefined;
            if (root && config) {
                const briefs = await Promise.all(briefPathsIn(e.prompt, config.briefFolders).map((path) => $.fs.read(path.startsWith('/') ? path : `${root}/${path}`).catch(() => '')));
                const paths = pagesMentionedBy([e.prompt, ...briefs], config).map((page) => page.page);
                extra = (await framedPages($, root, paths)).map((page) => `\n\n${page.text}`).join('');
            }
        }
        catch (error) {
            await report($, `skipped: ${String(error)}`);
        }
        return next(extra ? { ...e, prompt: `${e.prompt}${extra}` } : e);
    });
};

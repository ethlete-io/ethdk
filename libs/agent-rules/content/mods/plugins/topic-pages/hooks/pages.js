const strings = (value) => Array.isArray(value) ? value.filter((entry) => typeof entry === 'string' && entry !== '') : [];
export function parseConfig(text) {
    const raw = JSON.parse(text);
    const pages = Array.isArray(raw.pages) ? raw.pages : [];
    return {
        briefFolders: strings(raw.briefFolders),
        pages: pages.flatMap((entry) => typeof entry?.page === 'string'
            ? [{ page: entry.page, skills: strings(entry.skills), mentions: strings(entry.mentions) }]
            : []),
    };
}
/** The Markdown files a prompt names that lie in one of the brief folders. */
export function briefPathsIn(prompt, folders) {
    const paths = prompt.match(/[\w.@~/-]+\.md\b/g) ?? [];
    const isBrief = (path) => folders.some((folder) => `/${path}`.includes(`/${folder.replace(/\/+$/, '')}/`));
    return [...new Set(paths.filter(isBrief))];
}
export const pagesMentionedBy = (texts, config) => config.pages.filter((page) => page.mentions.some((mention) => texts.some((text) => text.includes(mention))));
export const framePage = (path, text) => `This repository gives this page to everyone who works on its topic (${path}):\n\n${text.trim()}`;

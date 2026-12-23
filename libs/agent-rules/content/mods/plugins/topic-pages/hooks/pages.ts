export type TopicPage = { page: string; skills: string[]; mentions: string[] };
export type TopicConfig = { briefFolders: string[]; pages: TopicPage[] };

const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && entry !== '') : [];

export function parseConfig(text: string): TopicConfig {
  const raw = JSON.parse(text) as { briefFolders?: unknown; pages?: unknown };
  const pages = Array.isArray(raw.pages) ? (raw.pages as Partial<TopicPage>[]) : [];

  return {
    briefFolders: strings(raw.briefFolders),
    pages: pages.flatMap((entry) =>
      typeof entry?.page === 'string'
        ? [{ page: entry.page, skills: strings(entry.skills), mentions: strings(entry.mentions) }]
        : [],
    ),
  };
}

/** The Markdown files a prompt names that lie in one of the brief folders. */
export function briefPathsIn(prompt: string, folders: string[]) {
  const paths = prompt.match(/[\w.@~/-]+\.md\b/g) ?? [];
  const isBrief = (path: string) => folders.some((folder) => `/${path}`.includes(`/${folder.replace(/\/+$/, '')}/`));

  return [...new Set(paths.filter(isBrief))];
}

export const pagesMentionedBy = (texts: string[], config: TopicConfig) =>
  config.pages.filter((page) => page.mentions.some((mention) => texts.some((text) => text.includes(mention))));

export const framePage = (path: string, text: string) =>
  `This repository gives this page to everyone who works on its topic (${path}):\n\n${text.trim()}`;

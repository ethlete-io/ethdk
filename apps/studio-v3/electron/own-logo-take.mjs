import { existsSync, readFileSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { logoColorsOf, ownLogoSvgOf, UNREADABLE_LOGO } from '../src/app/own-logo.ts';
import { adoptOption } from './adopt.mjs';
import { OWN_LOGO_ID } from './logo.mjs';
import { startStateOf } from './product-state.mjs';

/** The file the agent names the person's logo in; Studio takes it after the turn and removes it. */
export const OWN_LOGO_REQUEST = 'start/own-logo.json';
export const OWN_LOGO_LINE = 'Eigenes Logo übernommen.';

const LOGO_JSON = 'foundations/logo/logo.json';
const GIVEN_FILE = /(?:^|\/)((?:assets\/images|start\/(?:files|pictures))\/[^/\\]+)$/u;

/** Whether the agent named a file as the logo of the product `folder`. */
export const asksForOwnLogo = (folder) => existsSync(join(folder, OWN_LOGO_REQUEST));

/** Whether the logo of the product `folder` is the person's own. */
export const hasOwnLogo = (folder) => {
  try {
    return JSON.parse(readFileSync(join(folder, LOGO_JSON), 'utf8')).own === true;
  } catch {
    return false;
  }
};

/** The message that tells the agent why Studio did not take the logo file. */
export const logoFaultMessageOf = (fault) =>
  `Studio kann die Datei nicht als Logo nehmen: ${fault} Sag der Person das in einfachen Worten und bitte sie um eine andere Datei.`;

const ownLogoOf = async (bytes, pixelsOf) => {
  const { svg, type } = ownLogoSvgOf(bytes);
  const urls = [`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`];
  // A broken PNG inside an SVG is left out without an error, so it is drawn alone as well.
  if (type === 'png') urls.push(`data:image/png;base64,${Buffer.from(bytes).toString('base64')}`);
  const colors = logoColorsOf((await pixelsOf(urls))?.[0] ?? []);
  if (!colors) throw new Error(UNREADABLE_LOGO);

  return { bytes, colors };
};

/** Makes the file the agent named in `start/own-logo.json` the logo of the product `folder`; `given` are the paths outside of it that Studio gave this chat. Returns the `written` paths, or the `fault` as one sentence; nothing without a request. */
export async function takeOwnLogo(folder, { pixelsOf, given = [] }) {
  const request = join(folder, OWN_LOGO_REQUEST);
  if (!existsSync(request)) return {};
  try {
    const text = await readFile(request, 'utf8');
    let path;
    try {
      const named = JSON.parse(text).file;
      const file = GIVEN_FILE.exec(named)?.[1];
      path = given.includes(named) ? named : file && join(folder, file);
    } catch {
      path = null;
    }
    const bytes = path && (await readFile(path).catch(() => null));
    if (!bytes) return { fault: 'Die genannte Datei gibt es nicht.' };
    let own;
    try {
      own = await ownLogoOf(bytes, pixelsOf);
    } catch (error) {
      return { fault: error.message };
    }
    const { logoRounds } = await startStateOf(folder);
    const round = Math.max(0, ...logoRounds.map(({ number }) => number));
    await adoptOption(folder, { step: 'logo', round, id: OWN_LOGO_ID, own });

    return {
      written: [
        LOGO_JSON,
        'start/adopted.json',
        ...['', '-small', '-inverse'].map((drawing) => `assets/logo${drawing}.svg`),
        'assets/logo-original.png',
      ],
    };
  } finally {
    await rm(request, { force: true });
  }
}

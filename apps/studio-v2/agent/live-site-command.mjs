import {
  answerLiveBlock,
  liveBlockLineOf,
  liveSiteFromScan,
  liveSiteOf,
  scanLiveSite,
  unansweredBlocksOf,
  writeLiveSite,
} from '../server/live-site.mts';

/**
 * `live-site --url <url>` renders the product's existing website and records its building blocks;
 * `live-site --block <id>[,<id>...] --part <layer>/<name> | --open "<text>"` records how the draft answers them.
 * @param {{ designRoot: string; product: string; url?: string; block?: string; part?: string; open?: string; agentCommand: string }} options
 */
export async function liveSiteCommand({ designRoot, product, url, block, part, open, agentCommand }) {
  if (url) {
    const scanned = await scanLiveSite(url);
    const site = liveSiteFromScan(url, scanned, liveSiteOf(designRoot, product));
    writeLiveSite(designRoot, product, site);
    console.log(
      `Scanned ${site.pages.length} page${site.pages.length === 1 ? '' : 's'} of ${url}: ${site.pages.join(', ')}.`,
    );
    printBlocks(site, product, agentCommand);
    return;
  }
  const site = liveSiteOf(designRoot, product);
  if (!site)
    throw new Error(
      `${product} has no live site yet: run ${agentCommand} live-site --product ${product} --url <url> first.`,
    );
  if (!block) {
    printBlocks(site, product, agentCommand);
    return;
  }
  if ((part === undefined) === (open === undefined))
    throw new Error('live-site --block needs either --part <layer>/<name> or --open "<text>".');
  const answer = part === undefined ? { open: open ?? '' } : { part };
  const ids = block.split(',');
  const answered = ids.reduce((current, id) => answerLiveBlock(current, id, answer), site);
  writeLiveSite(designRoot, product, answered);
  console.log(
    part === undefined
      ? `Recorded ${ids.join(', ')} as an open point: ${open}`
      : `Recorded ${ids.join(', ')} as drawn by ${part}.`,
  );
  const left = unansweredBlocksOf(answered);
  console.log(
    left.length
      ? `Still to answer: ${left.map(({ id }) => id).join(', ')}.`
      : 'Every block of the live site is answered.',
  );
}

/**
 * @param {import('../server/live-site.mts').LiveSite} site
 * @param {string} product
 * @param {string} agentCommand
 */
function printBlocks(site, product, agentCommand) {
  console.log('Blocks of the live site:');
  for (const block of site.blocks) {
    const answer = block.answer
      ? 'part' in block.answer
        ? ` -> ${block.answer.part}`
        : ` -> open point: ${block.answer.open}`
      : '';
    console.log(`  ${liveBlockLineOf(block)}${answer}`);
  }
  if (!unansweredBlocksOf(site).length) return;
  console.log(
    'Answer each block before the pages are ready: the part of the draft that draws it, or an open point for the user ' +
      'when the draft leaves it out (a pages sketch is not ready while a block is unanswered):\n' +
      `  ${agentCommand} live-site --product ${product} --block <id>[,<id>...] --part <layer>/<name>\n` +
      `  ${agentCommand} live-site --product ${product} --block <id> --open "<what is open, in the user's language>"`,
  );
}

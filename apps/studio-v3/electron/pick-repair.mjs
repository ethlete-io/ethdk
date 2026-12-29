import { pickErrorOf } from './adopt.mjs';
import { pageFilesOf } from './page.mjs';

export const REPAIR_TEXT = 'Studio bringt diese Variante noch in Ordnung und übernimmt sie danach von selbst.';
export const REPAIRED_TEXT = 'Die Variante ist jetzt in Ordnung. Du kannst sie übernehmen.';

const repairMessageOf = ({ pageId, round, id }, reason) =>
  `Die Person hat die Variante ${pageFilesOf(pageId).dir}/layouts-round-${round}/${id} gewählt, aber Studio kann sie nicht in Bausteine zerlegen:\n${reason}\nKorrigiere die Dateien dieser Variante und ändere ihr Aussehen nicht.\n\nAntworte nicht darauf.`;

/**
 * The one repair turn after a pick Studio refused (see `PickRefusal`): `refused` tells the person and asks the agent,
 * `turnEnded` makes the same pick again with `pickAgain` once the chat `key` has no open turn, within the `check` of its last one. After `changed`, a change
 * the person made to the product meanwhile, it only tells them that it can be picked. `picked` forgets the repair.
 */
export function pickRepairsOf({ say, send, pickAgain, isTurnOpen }) {
  const open = new Map();

  return {
    refused: async ({ folder, reason, at, ...request }, place) => {
      const { key, productId, pageId, round, id } = request;
      const pick = { pageId, round, id };
      const running = open.get(key);
      say(key, productId, REPAIR_TEXT);
      if (running && JSON.stringify(running.pick) === JSON.stringify(pick)) {
        running.isChanged = false;

        return;
      }
      await send(key, productId, repairMessageOf(pick, reason), { silent: true, quiet: true, place, at });
      open.set(key, { folder, pick, request, isChanged: false });
    },
    changed: (productId) => {
      for (const repair of open.values()) if (repair.request.productId === productId) repair.isChanged = true;
    },
    turnEnded: async (key, check) => {
      const repair = open.get(key);
      if (!repair || isTurnOpen(key)) return;
      const { productId } = repair.request;
      const error = await pickErrorOf(repair.folder, repair.pick);
      if (open.get(key) !== repair) return;
      // The turn check still asks for the repair of this variant and tells the person how that ends.
      if (error) return void console.error(`Studio v3: ${productId}, the repaired pick is still refused: ${error}`);
      open.delete(key);
      if (repair.isChanged) say(key, productId, REPAIRED_TEXT);
      else await pickAgain(repair.request, check);
    },
    picked: (key) => open.delete(key),
    clear: () => open.clear(),
  };
}

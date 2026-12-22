import { pickErrorOf } from './adopt.mjs';
import { pageFilesOf } from './page.mjs';

export const REPAIR_TEXT =
  'Studio bringt diese Variante noch in Ordnung. Danach kannst du sie noch einmal wählen oder eine andere nehmen.';
export const REPAIRED_TEXT = 'Die Variante ist jetzt in Ordnung. Du kannst sie wählen.';
export const REPAIR_FAILED_TEXT = 'Studio konnte diese Variante nicht in Ordnung bringen. Bitte wähle eine andere.';

const repairMessageOf = ({ pageId, round, id }, reason) =>
  `Die Person hat die Variante ${pageFilesOf(pageId).dir}/layouts-round-${round}/${id} gewählt, aber Studio kann sie nicht in Bausteine zerlegen:\n${reason}\nKorrigiere die Dateien dieser Variante und ändere ihr Aussehen nicht.\n\nAntworte nicht darauf.`;

/**
 * The one repair turn after a pick Studio refused (see `PickRefusal`): `refused` tells the person and asks the agent,
 * `turnEnded` tells the person how it went once the chat `key` has no open turn. `picked` forgets the repair.
 */
export function pickRepairsOf({ say, send, isTurnOpen }) {
  const open = new Map();

  return {
    refused: async (key, { productId, folder, pick, reason, at }) => {
      const running = open.get(key);
      say(key, productId, REPAIR_TEXT);
      if (running && JSON.stringify(running.pick) === JSON.stringify(pick)) return;
      const repair = { productId, folder, pick };
      await send(key, productId, repairMessageOf(pick, reason), { silent: true, quiet: true, at });
      open.set(key, repair);
    },
    turnEnded: async (key) => {
      const repair = open.get(key);
      if (!repair || isTurnOpen(key)) return;
      open.delete(key);
      const error = await pickErrorOf(repair.folder, repair.pick);
      if (error) console.error(`Studio v3: ${repair.productId}, the repaired pick is still refused: ${error}`);
      say(key, repair.productId, error ? REPAIR_FAILED_TEXT : REPAIRED_TEXT);
    },
    picked: (key) => open.delete(key),
    clear: () => open.clear(),
  };
}

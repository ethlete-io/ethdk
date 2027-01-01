import { pickErrorOf } from './adopt.mjs';
import { layoutRoundTagOf, splitFindingOf } from './round-check.mjs';

export const REPAIR_TEXT = 'Studio bringt diese Variante noch in Ordnung und übernimmt sie danach von selbst.';
export const REPAIRED_TEXT = 'Die Variante ist jetzt in Ordnung. Du kannst sie übernehmen.';

/**
 * The one repair turn after a pick Studio refused (see `PickRefusal`): `refused` tells the person and gives the finding to `ask`,
 * `turnEnded` makes the same pick again with `pickAgain` once its chat has no open turn, within the `check` that ends last on the product, also one of another chat. After `changed`, a change
 * the person made to the product meanwhile, it only tells them that it can be picked. `stopped` asks again after a stop of its chat took the question back, and forgets the repair when the `check` of the stopped chat gave its fault up. `pickOf` gives the pick a chat still waits for. `isInRepair` tells whether the repair of a pick runs or is about to: its chat has a turn and did not give the fault up. `picked` forgets the repair.
 */
export function pickRepairsOf({ say, ask, pickAgain, isTurnOpen, isTurnComing, isGivenUp, isLeftToLater }) {
  const open = new Map();
  const findingOf = ({ pageId, round, id }, reason) =>
    splitFindingOf({ pageId, round, variant: { id, name: id }, reason });
  const askFor = (request, reason, options) => ask(request.key, request.productId, findingOf(request, reason), options);

  return {
    refused: async ({ folder, reason, at, ...request }, place) => {
      const { key, productId, pageId, round, id } = request;
      const pick = { pageId, round, id };
      const running = open.get(key);
      say(key, productId, REPAIR_TEXT);
      if (running && JSON.stringify(running.pick) === JSON.stringify(pick)) {
        running.isChanged = false;
        if (isTurnOpen(key)) await askFor(request, reason);

        return;
      }
      const repair = { folder, pick, request, isChanged: false };
      // Before the turn opens: a check that ends meanwhile would tell that the variant is left out.
      open.set(key, repair);
      try {
        await askFor(request, reason, { place, at });
      } catch (error) {
        if (open.get(key) === repair) open.delete(key);
        throw error;
      }
    },
    changed: (productId) => {
      for (const repair of open.values()) if (repair.request.productId === productId) repair.isChanged = true;
    },
    turnEnded: async (productId, check) => {
      for (const [key, repair] of [...open]) {
        if (repair.request.productId !== productId || isTurnOpen(key)) continue;
        const error = await pickErrorOf(repair.folder, repair.pick);
        if (open.get(key) !== repair) continue;
        if (error) {
          // The turn check still asks for the repair of this variant and tells the person how that ends.
          console.error(`Studio v3: ${productId}, the repaired pick is still refused: ${error}`);
          continue;
        }
        if (await isLeftToLater(productId, check)) return;
        if (open.get(key) !== repair) continue;
        open.delete(key);
        if (repair.isChanged) say(key, productId, REPAIRED_TEXT);
        else await pickAgain(repair.request, check);
      }
    },
    stopped: async (key, check) => {
      const repair = open.get(key);
      const reason = repair && (await pickErrorOf(repair.folder, repair.pick));
      if (!reason || open.get(key) !== repair) return;
      if (check?.isGivenUp(findingOf(repair.request, reason).key)) open.delete(key);
      else await askFor(repair.request, reason);
    },
    pickOf: (key, productId) => {
      const repair = open.get(key);

      return repair?.request.productId === productId ? repair.pick : null;
    },
    isInRepair: (productId, pageId, { key: fault, round, variantId }) =>
      [...open].some(
        ([key, { request, pick }]) =>
          request.productId === productId &&
          pick.pageId === pageId &&
          round === layoutRoundTagOf(pick.round) &&
          variantId === pick.id &&
          (isTurnOpen(key) || isTurnComing(key)) &&
          !isGivenUp(key, fault),
      ),
    picked: (key) => open.delete(key),
    clear: () => open.clear(),
  };
}

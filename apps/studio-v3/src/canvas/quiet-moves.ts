const quiet = new Set<Node>();

/** From here on no observer hears that `node` changes its place, until the function it returns is called. */
export const keepMovesQuiet = (node: Node) => {
  quiet.add(node);

  return () => {
    quiet.delete(node);
  };
};

const isQuiet = ({ type, addedNodes, removedNodes }: MutationRecord) =>
  type === 'childList' && [...addedNodes, ...removedNodes].every((node) => quiet.has(node));

export const heardOf = (records: MutationRecord[]) => (quiet.size ? records.filter((one) => !isQuiet(one)) : records);

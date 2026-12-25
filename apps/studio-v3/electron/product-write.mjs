/** `replaceFiles` for a writer outside of a pick: finishes a replacement Studio stopped in the middle of first. Call it under `serialized(folder)`. */
export const writeProduct = async (folder, { next = {}, remove = [] }) => {
  // The writers are loaded by the modules `start-page-replace.mjs` itself needs while it starts.
  const { finishReplaceFiles, replaceFiles } = await import('./start-page-replace.mjs');
  await finishReplaceFiles(folder);
  await replaceFiles(folder, { next, remove, draws: false });
};

export const jsonTextOf = (value) => `${JSON.stringify(value, null, 2)}\n`;

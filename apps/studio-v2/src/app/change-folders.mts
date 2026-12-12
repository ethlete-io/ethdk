const SDK_VIEWS = '/.studio-sdk/';

/**
 * Whether a change in `folder` re-imports `entry`. An inherited SDK view is served from a virtual module: only the
 * event for its own folder says its source changed, a sample or part change elsewhere in the product does not.
 */
export const folderChangesEntry = (folder: string, entry: string | null | undefined) =>
  !!entry && entry.startsWith(`${folder}/`) && (!entry.includes(SDK_VIEWS) || `${folder}/`.includes(SDK_VIEWS));

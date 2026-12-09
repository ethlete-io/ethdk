export type SdkScope = { workspaceRoot: string; projectRoot: string };

/** Whether a module at `path` imports `@ethlete/*` from the product's installed SDK instead of this workspace's. */
export const resolvesProductSdk = (path: string, { workspaceRoot, projectRoot }: SdkScope) =>
  !path.startsWith(workspaceRoot) || path.startsWith(`${projectRoot}/`);

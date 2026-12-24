import { fileURLToPath } from 'node:url';

const configFile = fileURLToPath(new URL('../vite.config.mts', import.meta.url));

/** Creates Studio's Vite server on `port`, or on the port of the config file; a window can load from it until it is closed. */
export const createStudioServer = async (port) => {
  const { createServer, loadConfigFromFile, mergeConfig } = await import('vite');
  const { config } = await loadConfigFromFile({ command: 'serve', mode: 'development' }, configFile);
  const server = { host: '127.0.0.1', ...(port ? { port, ws: { clientPort: port } } : {}) };

  // Vite closes its server and opens a new one when a config or env file it knows changes: a window that loads in
  // between gets a refused connection and stays empty.
  return createServer({ ...mergeConfig(config, { server }), configFile: false, envDir: false });
};

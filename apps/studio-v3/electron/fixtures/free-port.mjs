import { freePort } from '../free-port.mjs';

export { freePort };

export const appPort = (envName = 'STUDIO_V3_PORT') =>
  process.env[envName] ? Number(process.env[envName]) : freePort();

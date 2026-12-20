import { createServer } from 'node:net';

export const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });

export const appPort = (envName = 'STUDIO_V3_PORT') =>
  process.env[envName] ? Number(process.env[envName]) : freePort();

import type { ServerResponse } from 'node:http';

export const sendJson = (res: ServerResponse, status: number, value: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
};

export const jsonText = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

export const isFolderName = (name: string) => /^[\w.-]+$/u.test(name) && !/^\.\.?$/u.test(name);

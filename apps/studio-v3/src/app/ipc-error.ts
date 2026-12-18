const ELECTRON_PREFIX = /^Error invoking remote method '[^']*': (?:\w*Error: )?/;

export const ipcErrorText = (message: string) => message.replace(ELECTRON_PREFIX, '');

export const unwrapIpcErrors = <T extends object>(api: T): T =>
  Object.fromEntries(
    Object.entries(api).map(([name, member]) => [
      name,
      typeof member === 'function'
        ? (...args: unknown[]) => {
            const result: unknown = member(...args);
            return result instanceof Promise
              ? result.catch((error: unknown) => {
                  throw error instanceof Error ? new Error(ipcErrorText(error.message)) : error;
                })
              : result;
          }
        : member,
    ]),
  ) as T;

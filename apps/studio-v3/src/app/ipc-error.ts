const ELECTRON_PREFIX = /^Error invoking remote method '[^']*': (?:(\w*Error): )?/;

export const ipcErrorText = (message: string) => message.replace(ELECTRON_PREFIX, '');

const unwrappedOf = ({ message }: Error) =>
  Object.assign(new Error(ipcErrorText(message)), { name: ELECTRON_PREFIX.exec(message)?.[1] ?? 'Error' });

export const unwrapIpcErrors = <T extends object>(api: T): T =>
  Object.fromEntries(
    Object.entries(api).map(([name, member]) => [
      name,
      typeof member === 'function'
        ? (...args: unknown[]) => {
            const result: unknown = member(...args);
            return result instanceof Promise
              ? result.catch((error: unknown) => {
                  throw error instanceof Error ? unwrappedOf(error) : error;
                })
              : result;
          }
        : member,
    ]),
  ) as T;

const FOR_THE_PERSON = ['RefusalError', 'PickNotTakenError'];
const FAILED = 'Das hat gerade nicht geklappt. Versuch es noch einmal.';

/** What the chat says about a call that failed: the sentence of a refusal, of anything else only that it failed. */
export const chatErrorTextOf = (error: unknown) =>
  error instanceof Error && FOR_THE_PERSON.includes(error.name) ? error.message : FAILED;

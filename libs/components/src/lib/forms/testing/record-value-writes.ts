/** Records every write to the native `value` property of this one element. */
export const recordValueWrites = (element: HTMLInputElement | HTMLTextAreaElement) => {
  const writes: string[] = [];
  const native = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!;

  Object.defineProperty(element, 'value', {
    configurable: true,
    get: () => native.get!.call(element),
    set: (value: string) => {
      writes.push(value);
      native.set!.call(element, value);
    },
  });

  return writes;
};

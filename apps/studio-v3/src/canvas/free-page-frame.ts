const ROOT_PX = 10;
export const FORWARDED_EVENTS = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'dblclick',
  'wheel',
  'keydown',
] as const;

export type LocalRect = { left: number; top: number; width: number; height: number };

/** Every `@font-face` rule of `document`, as css text with absolute urls, for a frame document that has none of Studio's fonts. */
export const fontFacesOf = (document: Document) =>
  [...document.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules];
      } catch {
        return [];
      }
    })
    .filter((rule) => rule instanceof CSSFontFaceRule)
    .map((rule) =>
      rule.cssText.replace(
        /url\((["']?)(.*?)\1\)/gu,
        (...[, quote, url]: string[]) =>
          `url(${quote}${new URL(url ?? '', rule.parentStyleSheet?.href ?? document.baseURI).href}${quote})`,
      ),
    )
    .join('\n');

/** Theme variables with rem lengths (of Studio's 10px root) as px, so a free page keeps the browser's own root size. */
export const rootStyleOf = (style: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(style).map(([name, value]) => {
      const rem = /^(\d*\.?\d+)rem$/u.exec(value);

      return [name, rem ? `${Number(rem[1]) * ROOT_PX}px` : value];
    }),
  );

/** Whether an event of any realm carries a pointer position. */
export const isMouseEvent = (event: Event): event is MouseEvent => 'clientX' in event;

/** A copy of an event from a frame document, at `point` in the canvas document, to dispatch there. The event comes from the frame's own realm, so its type is read from `type`, never by `instanceof`. */
export const eventCopyOf = (event: Event, point: { x: number; y: number }): Event | null => {
  if (event.type === 'keydown')
    return new KeyboardEvent(event.type, { key: (event as KeyboardEvent).key, bubbles: true, cancelable: true });
  if (!isMouseEvent(event)) return null;
  const init = {
    bubbles: true,
    cancelable: true,
    clientX: point.x,
    clientY: point.y,
    button: event.button,
    buttons: event.buttons,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
  };
  if (event.type === 'wheel') {
    const { deltaX, deltaY } = event as WheelEvent;

    return new WheelEvent(event.type, { ...init, deltaX, deltaY });
  }
  if (event.type.startsWith('pointer'))
    return new PointerEvent(event.type, { ...init, pointerId: (event as PointerEvent).pointerId });

  return new MouseEvent(event.type, init);
};

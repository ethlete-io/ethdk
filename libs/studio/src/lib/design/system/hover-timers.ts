/** The shortest timer delay `heldHoverTimersScript` holds: a shorter one is the hover's own reaction, not a delayed one. */
export const HELD_HOVER_DELAY_MS = 50;

const HOVER_EVENTS = ['pointerover', 'pointerenter', 'pointermove', 'mouseover', 'mouseenter', 'mousemove'];

/**
 * A page init script after which a `setTimeout` or `setInterval` of at least `HELD_HOVER_DELAY_MS` started by a hover
 * event never fires, so a forced hover cannot open a delayed tooltip.
 */
export const heldHoverTimersScript = `(() => {
  const realSetTimeout = window.setTimeout;
  const realSetInterval = window.setInterval;
  let hovering = false;
  const held = (delay) => hovering && Number(delay) >= ${HELD_HOVER_DELAY_MS};

  for (const type of ${JSON.stringify(HOVER_EVENTS)})
    addEventListener(
      type,
      () => {
        if (hovering) return;

        hovering = true;
        realSetTimeout.call(window, () => (hovering = false));
      },
      { capture: true },
    );

  window.setTimeout = function (handler, delay, ...rest) {
    return held(delay) ? realSetTimeout.call(window, () => undefined, 2147483647) : realSetTimeout.call(this, handler, delay, ...rest);
  };
  window.setInterval = function (handler, delay, ...rest) {
    return held(delay) ? realSetTimeout.call(window, () => undefined, 2147483647) : realSetInterval.call(this, handler, delay, ...rest);
  };
})()`;

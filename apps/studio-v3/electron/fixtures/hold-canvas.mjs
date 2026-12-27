/** The canvas says nothing of `kinds` until the returned function runs. */
export const holdCanvas = async (canvas, kinds) => {
  await canvas.evaluate((heldKinds) => {
    const { postMessage } = MessagePort.prototype;
    const held = [];
    MessagePort.prototype.postMessage = function (message, ...rest) {
      if (heldKinds.includes(message?.kind)) held.push(() => postMessage.call(this, message, ...rest));
      else postMessage.call(this, message, ...rest);
    };
    window.heldMessages = held;
    window.releaseHeld = () => {
      MessagePort.prototype.postMessage = postMessage;
      for (const send of held) send();
    };
  }, kinds);

  return () => canvas.evaluate(() => window.releaseHeld());
};

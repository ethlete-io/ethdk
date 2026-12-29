import assert from 'node:assert/strict';

/** Runs `expression` in the main process of the running Studio, through its inspector. */
export const inMain = async (port, expression) => {
  const [target] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener('open', done);
    socket.addEventListener('error', fail);
  });
  const answer = await new Promise((done) => {
    socket.addEventListener('message', ({ data }) => done(JSON.parse(data)));
    socket.send(
      JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, includeCommandLineAPI: true, awaitPromise: true } }),
    );
  });
  socket.close();
  assert.equal(answer.result.exceptionDetails, undefined, JSON.stringify(answer.result.exceptionDetails));

  return answer.result.result.value;
};

/** A PNG drawn in `page`: `[width, height, hue]`. */
export const drawnPng = (page, [width, height, hue]) =>
  page
    .evaluate(
      ([w, h, colour]) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const context = canvas.getContext('2d');
        const fill = context.createLinearGradient(0, 0, w, h);
        fill.addColorStop(0, `hsl(${colour} 60% 35%)`);
        fill.addColorStop(1, `hsl(${colour + 40} 70% 70%)`);
        context.fillStyle = fill;
        context.fillRect(0, 0, w, h);

        return canvas.toDataURL('image/png').split(',')[1];
      },
      [width, height, hue],
    )
    .then((data) => Buffer.from(data, 'base64'));

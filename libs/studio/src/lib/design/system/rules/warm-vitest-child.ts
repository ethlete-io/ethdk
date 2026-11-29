import { startWarmVitest } from './warm-vitest';
import { WarmVitestReply, WarmVitestRequest } from './warm-vitest-process';

const root = process.argv[2] ?? '';
const config = process.argv[3] ?? '';
const send = (reply: WarmVitestReply) => process.send?.(reply);
const warming = startWarmVitest({ root, config });

process.once('disconnect', () => {
  void warming
    .then((warm) => warm.close())
    .catch(() => undefined)
    .finally(() => process.exit(0));
});

warming.then(
  (warm) => {
    process.on('message', (request: WarmVitestRequest) => {
      void warm.run(request.specs, request.watched).then((result) => send({ id: request.id, result }));
    });
    send({ ready: true });
  },
  (error: unknown) => {
    send({ failed: String(error) });
    process.exit(1);
  },
);

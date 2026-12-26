import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { createDefaultRetryFn, createGqlMutationViaPost, gql, ShouldRetryRequestFn, withDefaultRetry } from '../index';
import { useScenario } from './harness';

const isStatus = (status: number) => (entry: { error: unknown }) =>
  entry.error instanceof HttpErrorResponse && entry.error.status === status;

describe('retryState after the automatic retries are exhausted', () => {
  const scenario = useScenario({
    clientOptions: { keepUnusedFor: 0 },
    clientFeatures: [withDefaultRetry({ maxAttempts: 2, baseDelayMs: 100, jitter: 0 })],
  });

  it('still offers a manual retry for a transient failure', () => {
    const s = scenario();
    s.api.on('GET', '/down', () => ({ status: 503, body: { message: 'down' } }));

    const getDown = s.get<{ response: unknown }>('/down');
    const c = s.consumer();
    const query = c.run(() => getDown());

    for (const delay of [0, 200, 400]) {
      s.tick(delay);
      s.tick(1);
    }

    expect(s.api.requestCount('GET', '/down')).toBe(3);
    expect(query.error()?.retryState.retry).toBe(true);

    s.expectError(isStatus(503));
    c.destroy();
  });

  it('offers no manual retry for a failure a retry cannot fix', () => {
    const s = scenario();
    s.api.on('GET', '/missing', () => ({ status: 404, body: { message: 'missing' } }));

    const getMissing = s.get<{ response: unknown }>('/missing');
    const c = s.consumer();
    const query = c.run(() => getMissing());

    s.flush();

    expect(s.api.requestCount('GET', '/missing')).toBe(1);
    expect(query.error()?.retryState).toEqual({ retry: false });

    s.expectError(isStatus(404));
    c.destroy();
  });

  it('hands a custom policy the real number of retries spent', () => {
    const s = scenario();
    s.api.on('GET', '/counted', () => ({ status: 503, body: { message: 'down' } }));

    const seen: number[] = [];
    const retryFn: ShouldRetryRequestFn = ({ retryCount }) => {
      seen.push(retryCount);

      return retryCount <= 2 ? { retry: true, delay: 10 } : { retry: false };
    };

    const getCounted = s.get<{ response: unknown }>('/counted').clone({ retryFn });
    const c = s.consumer();
    const query = c.run(() => getCounted());

    s.flush();

    expect(s.api.requestCount('GET', '/counted')).toBe(3);
    expect(seen.slice(0, 3)).toEqual([1, 2, 3]);
    expect(query.error()?.retryState.retry).toBe(true);

    s.expectError(isStatus(503));
    c.destroy();
  });
});

describe('retryState without a retry feature', () => {
  const scenario = useScenario({ clientOptions: { keepUnusedFor: 0 } });

  it('offers a manual retry for a transient failure it never retried', () => {
    const s = scenario();
    s.api.on('GET', '/down', () => ({ status: 503, body: { message: 'down' } }));

    const getDown = s.get<{ response: unknown }>('/down');
    const c = s.consumer();
    const query = c.run(() => getDown());

    s.flush();

    expect(s.api.requestCount('GET', '/down')).toBe(1);
    expect(query.error()?.retryState.retry).toBe(true);

    s.expectError(isStatus(503));
    c.destroy();
  });

  it('offers a manual retry for a POST', () => {
    const s = scenario();
    s.api.on('POST', '/orders', () => ({ status: 503, body: { message: 'down' } }));

    const createOrder = s.post<{ response: unknown; body: { id: string } }>('/orders');
    const c = s.consumer();
    const query = c.run(() => createOrder());

    c.run(() => query.execute({ args: { body: { id: '1' } } }));
    s.flush();

    expect(query.error()?.code).toBe(503);
    expect(query.error()?.retryState.retry).toBe(true);

    s.expectError(isStatus(503));
    c.destroy();
  });
});

describe('retryState with a configured policy', () => {
  describe('on a client whose retryableStatusCodes leave the status out', () => {
    const scenario = useScenario({
      clientOptions: { keepUnusedFor: 0 },
      clientFeatures: [withDefaultRetry({ retryableStatusCodes: [429], baseDelayMs: 100, jitter: 0 })],
    });

    it('offers no manual retry', () => {
      const s = scenario();
      s.api.on('GET', '/down', () => ({ status: 503, body: { message: 'down' } }));

      const getDown = s.get<{ response: unknown }>('/down');
      const c = s.consumer();
      const query = c.run(() => getDown());

      s.flush();

      expect(s.api.requestCount('GET', '/down')).toBe(1);
      expect(query.error()?.retryState).toEqual({ retry: false });

      s.expectError(isStatus(503));
      c.destroy();
    });
  });

  describe('on a client whose retryableStatusCodes predicate adds a status to the defaults', () => {
    const scenario = useScenario({
      clientOptions: { keepUnusedFor: 0 },
      clientFeatures: [
        withDefaultRetry({
          retryableStatusCodes: (status, byDefault) => byDefault || status === 500,
          maxAttempts: 2,
          baseDelayMs: 100,
          jitter: 0,
        }),
      ],
    });

    it('retries the added status', () => {
      const s = scenario();
      s.api.on('GET', '/restarting', () => ({ status: 500, body: { message: 'restarting' } }));

      const getRestarting = s.get<{ response: unknown }>('/restarting');
      const c = s.consumer();
      const query = c.run(() => getRestarting());

      for (const delay of [0, 200, 400]) {
        s.tick(delay);
        s.tick(1);
      }

      expect(s.api.requestCount('GET', '/restarting')).toBe(3);
      expect(query.error()?.retryState.retry).toBe(true);

      s.expectError(isStatus(500));
      c.destroy();
    });

    it('still retries a default status and skips one neither retries', () => {
      const s = scenario();
      s.api.on('GET', '/down', () => ({ status: 503, body: { message: 'down' } }));
      s.api.on('GET', '/missing', () => ({ status: 404, body: { message: 'missing' } }));

      const getDown = s.get<{ response: unknown }>('/down');
      const getMissing = s.get<{ response: unknown }>('/missing');
      const c = s.consumer();
      c.run(() => getDown());
      c.run(() => getMissing());

      for (const delay of [0, 200, 400]) {
        s.tick(delay);
        s.tick(1);
      }

      expect(s.api.requestCount('GET', '/down')).toBe(3);
      expect(s.api.requestCount('GET', '/missing')).toBe(1);

      s.expectError(isStatus(503));
      s.expectError(isStatus(404));
      c.destroy();
    });
  });

  describe('on a client with its own retryFn', () => {
    const scenario = useScenario({ clientOptions: { keepUnusedFor: 0, retryFn: () => ({ retry: false }) } });

    it('offers no manual retry when the policy declines', () => {
      const s = scenario();
      s.api.on('GET', '/down', () => ({ status: 503, body: { message: 'down' } }));

      const getDown = s.get<{ response: unknown }>('/down');
      const c = s.consumer();
      const query = c.run(() => getDown());

      s.flush();

      expect(query.error()?.retryState).toEqual({ retry: false });

      s.expectError(isStatus(503));
      c.destroy();
    });
  });

  describe('for a request the policy never repeats on its own', () => {
    const renameUserDoc = gql`
      mutation RenameUser {
        renameUser {
          ok
        }
      }
    `;

    const cases = (['POST', 'PATCH', 'gql mutation'] as const).flatMap((kind) => [
      { kind, status: 503, offered: true },
      { kind, status: 429, offered: true },
      { kind, status: 500, offered: false },
      { kind, status: 400, offered: false },
    ]);

    const failOnce = (s: ReturnType<ReturnType<typeof useScenario>>, kind: (typeof cases)[number]['kind']) => {
      const c = s.consumer();

      if (kind === 'gql mutation') {
        const query = c.run(() => createGqlMutationViaPost(s.clientRef)<{ response: unknown }>(renameUserDoc)());
        c.run(() => query.execute());

        return { c, query };
      }

      const creator = kind === 'POST' ? s.post<{ response: unknown }>('/') : s.patch<{ response: unknown }>('/');
      const query = c.run(() => creator());
      c.run(() => query.execute());

      return { c, query };
    };

    const itOffersManualRetryByStatus = (scenario: ReturnType<typeof useScenario>) =>
      it.each(cases)('$kind with $status: manual retry offered is $offered', ({ kind, status, offered }) => {
        const s = scenario();
        const method = kind === 'PATCH' ? 'PATCH' : 'POST';
        s.api.on(method, '/', () => ({ status, body: { message: 'failed' } }));

        const { c, query } = failOnce(s, kind);
        s.tick();
        s.tick(60_000);

        expect(s.api.requestCount(method, '/')).toBe(1);
        expect(query.error()?.retryState.retry).toBe(offered);

        s.expectError(isStatus(status));
        c.destroy();
      });

    describe('with withDefaultRetry()', () => {
      itOffersManualRetryByStatus(
        useScenario({ clientOptions: { keepUnusedFor: 0 }, clientFeatures: [withDefaultRetry({ jitter: 0 })] }),
      );
    });

    describe('with a single automatic attempt', () => {
      itOffersManualRetryByStatus(
        useScenario({
          clientOptions: { keepUnusedFor: 0 },
          clientFeatures: [withDefaultRetry({ maxAttempts: 1, jitter: 0 })],
        }),
      );
    });

    describe('without any policy', () => {
      itOffersManualRetryByStatus(useScenario({ clientOptions: { keepUnusedFor: 0 } }));
    });

    describe('with a configured status', () => {
      const scenario = useScenario({
        clientOptions: { keepUnusedFor: 0 },
        clientFeatures: [
          withDefaultRetry({ jitter: 0, retryableStatusCodes: (status, byDefault) => byDefault || status === 500 }),
        ],
      });

      it('offers the manual retry for that status', () => {
        const s = scenario();
        s.api.on('POST', '/', () => ({ status: 500, body: { message: 'failed' } }));

        const { c, query } = failOnce(s, 'POST');
        s.flush();

        expect(query.error()?.retryState.retry).toBe(true);

        s.expectError(isStatus(500));
        c.destroy();
      });
    });

    describe('with a custom retryFn that reads idempotent', () => {
      const retryFn: ShouldRetryRequestFn = ({ idempotent }) =>
        idempotent ? { retry: true, delay: 100 } : { retry: false };
      const scenario = useScenario({ clientOptions: { keepUnusedFor: 0, retryFn } });

      it('leaves the answer to that retryFn', () => {
        const s = scenario();
        s.api.on('POST', '/', () => ({ status: 503, body: { message: 'down' } }));

        const { c, query } = failOnce(s, 'POST');
        s.flush();

        expect(s.api.requestCount('POST', '/')).toBe(1);
        expect(query.error()?.retryState).toEqual({ retry: false });

        s.expectError(isStatus(503));
        c.destroy();
      });
    });
  });

  describe('on a client whose retryFn answers a manual retry differently', () => {
    const defaultRetry = createDefaultRetryFn({ maxAttempts: 2, baseDelayMs: 100, jitter: 0 });
    const retryFn: ShouldRetryRequestFn = (options) =>
      defaultRetry(options.manual ? { ...options, idempotent: true } : options);

    const scenario = useScenario({ clientOptions: { keepUnusedFor: 0, retryFn } });

    it('sends a failing POST once and still offers the manual retry', () => {
      const s = scenario();
      s.api.on('POST', '/orders', () => ({ status: 503, body: { message: 'down' } }));

      const createOrder = s.post<{ response: unknown; body: { id: string } }>('/orders');
      const c = s.consumer();
      const query = c.run(() => createOrder());

      c.run(() => query.execute({ args: { body: { id: '1' } } }));
      s.flush();

      expect(s.api.requestCount('POST', '/orders')).toBe(1);
      expect(query.error()?.retryState.retry).toBe(true);

      s.expectError(isStatus(503));
      c.destroy();
    });

    it('offers no manual retry for a POST that a retry cannot fix', () => {
      const s = scenario();
      s.api.on('POST', '/orders', () => ({ status: 422, body: { message: 'invalid' } }));

      const createOrder = s.post<{ response: unknown; body: { id: string } }>('/orders');
      const c = s.consumer();
      const query = c.run(() => createOrder());

      c.run(() => query.execute({ args: { body: { id: '1' } } }));
      s.flush();

      expect(s.api.requestCount('POST', '/orders')).toBe(1);
      expect(query.error()?.retryState).toEqual({ retry: false });

      s.expectError(isStatus(422));
      c.destroy();
    });
  });

  describe('on a creator with its own retryFn', () => {
    const scenario = useScenario({ clientOptions: { keepUnusedFor: 0 } });

    it('offers no manual retry when the policy declines', () => {
      const s = scenario();
      s.api.on('GET', '/down', () => ({ status: 503, body: { message: 'down' } }));

      const getDown = s.get<{ response: unknown }>('/down').clone({ retryFn: () => ({ retry: false }) });
      const c = s.consumer();
      const query = c.run(() => getDown());

      s.flush();

      expect(query.error()?.retryState).toEqual({ retry: false });

      s.expectError(isStatus(503));
      c.destroy();
    });
  });
});

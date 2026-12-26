import { HttpErrorResponse } from '@angular/common/http';
import { Signal, signal } from '@angular/core';
import { ReactiveNode, SIGNAL } from '@angular/core/primitives/signals';
import { createSecureGetQuery, createSecureGqlQueryViaPost, gql, withArgs } from '../index';
import { describe, expect, it } from 'vitest';
import { mintToken, useScenario } from './harness';

const tokenPair = (delay: number) => ({
  body: { accessToken: mintToken({ expiresInMs: 900000 }), refreshToken: mintToken({ expiresInMs: 3600000 }) },
  delay,
});

type Item = { response: { id: string } };

const isStatus = (status: number) => (entry: { error: unknown }) =>
  entry.error instanceof HttpErrorResponse && entry.error.status === status;

const settleCascade = async (s: { tick: (ms?: number) => void }, rounds = 20) => {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
    s.tick(50);
  }
};

const liveConsumerCount = (source: Signal<unknown>) => {
  let count = 0;

  for (let link = (source[SIGNAL] as ReactiveNode).consumers; link; link = link.nextConsumer) count++;

  return count;
};

describe('auth refresh with several requests in flight', () => {
  const scenario = useScenario({ clientOptions: { keepUnusedFor: 0 } });

  it('three secure requests whose 401s land before, during and after one refresh all retry once with the new token', async () => {
    const s = scenario();
    const auth = s.auth({ autoRetryOn401: true });

    s.api.protect('/secure/**');
    s.api.once('GET', '/secure/a', () => ({ status: 401, body: { message: 'revoked' } }));
    s.api.once('GET', '/secure/b', () => ({ status: 401, body: { message: 'revoked' }, delay: 100 }));
    s.api.once('GET', '/secure/c', () => ({ status: 401, body: { message: 'revoked' }, delay: 600 }));
    s.api.on('GET', '/secure/:id', ({ params }) => ({ body: { id: params['id'] } }));
    s.api.once('POST', '/auth/refresh', () => tokenPair(300));

    const getA = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/a');
    const getB = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/b');
    const getC = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/c');

    const c = s.consumer();
    c.run(() => auth.queries.login.execute({ body: {} }));
    await s.settle();
    const tokenAtLogin = auth.accessToken();

    const a = c.run(() => getA());
    const b = c.run(() => getB());
    const cq = c.run(() => getC());
    s.tick();
    expect(s.api.pending()).toHaveLength(3);

    await settleCascade(s);

    const newToken = auth.accessToken();
    expect(newToken).not.toBe(tokenAtLogin);
    expect(s.api.requestCount('POST', '/auth/refresh')).toBe(1);

    for (const path of ['/secure/a', '/secure/b', '/secure/c']) {
      const sent = s.api.requests.filter((r) => r.path === path);
      expect(sent).toHaveLength(2);
      expect(sent[1]?.headers.get('Authorization')).toBe(`Bearer ${newToken}`);
    }

    expect(a.response()).toEqual({ id: 'a' });
    expect(b.response()).toEqual({ id: 'b' });
    expect(cq.response()).toEqual({ id: 'c' });
    expect([a.loading(), b.loading(), cq.loading()]).toEqual([null, null, null]);

    s.expectError(isStatus(401));
    s.expectError(isStatus(401));
    s.expectError(isStatus(401));
    c.destroy();
  });

  it('secure queries started while a refresh is in flight send the new token once its response lands', async () => {
    const s = scenario();
    const auth = s.auth();

    s.api.protect('/secure/**');
    s.api.on('GET', '/secure/:id', ({ params }) => ({ body: { id: params['id'] } }));
    s.api.once('POST', '/auth/refresh', () => tokenPair(300));

    const getA = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/a');
    const getB = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/b');

    const c = s.consumer();
    c.run(() => auth.queries.login.execute({ body: {} }));
    await s.settle();
    const tokenAtLogin = auth.accessToken();

    s.run(() => auth.queries.refresh.execute({ body: { token: auth.refreshToken()! } }));
    s.tick(50);

    const a = c.run(() => getA());
    const b = c.run(() => getB());
    s.tick(50);
    expect(s.api.requestCount('GET', '/secure/a')).toBe(0);

    await settleCascade(s);

    const newToken = auth.accessToken();
    expect(newToken).not.toBe(tokenAtLogin);

    for (const path of ['/secure/a', '/secure/b']) {
      const sent = s.api.requests.filter((r) => r.path === path);
      expect(sent.map((r) => r.headers.get('Authorization'))).toEqual([`Bearer ${newToken}`]);
    }

    expect(a.response()).toEqual({ id: 'a' });
    expect(b.response()).toEqual({ id: 'b' });
    c.destroy();
  });

  it('a refresh that fails while three 401s wait on it runs onRefreshFailure once, logs out once and retries nothing', async () => {
    const s = scenario();
    let failures = 0;
    const auth = s.auth({
      autoRetryOn401: true,
      onRefreshFailure: ({ logout }) => {
        failures++;
        logout();
      },
    });

    s.api.protect('/secure/**');
    s.api.on('GET', '/secure/:id', () => ({ status: 401, body: { message: 'revoked' } }));
    s.api.once('POST', '/auth/refresh', () => ({
      status: 400,
      body: { message: 'refresh token revoked' },
      delay: 200,
    }));

    const getA = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/a');
    const getB = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/b');
    const getC = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/c');

    const c = s.consumer();
    c.run(() => auth.queries.login.execute({ body: {} }));
    await s.settle();

    const queries = [c.run(() => getA()), c.run(() => getB()), c.run(() => getC())];
    s.tick();

    await settleCascade(s);

    expect(failures).toBe(1);
    expect(auth.sessionStatus()).toBe('anonymous');
    expect(auth.sessionEndCause()).toBe('expired');
    expect(auth.accessToken()).toBeNull();
    expect(s.api.requestCount('POST', '/auth/refresh')).toBe(1);
    expect(s.api.requestCount('GET', '/secure/a')).toBe(1);
    expect(s.api.requestCount('GET', '/secure/b')).toBe(1);
    expect(s.api.requestCount('GET', '/secure/c')).toBe(1);
    expect(queries.map((q) => q.loading())).toEqual([null, null, null]);

    s.expectError(isStatus(400));
    while (s.errors.some(isStatus(401))) s.expectError(isStatus(401));
    c.destroy();
  });

  it('a logout while a 401-driven refresh is in flight drops the late pair and retries none of the waiting requests', async () => {
    const s = scenario();
    const auth = s.auth({ autoRetryOn401: true });

    s.api.protect('/secure/**');
    s.api.on('GET', '/secure/:id', () => ({ status: 401, body: { message: 'revoked' } }));
    s.api.once('POST', '/auth/refresh', () => tokenPair(1000));

    const getA = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/a');
    const getB = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/b');
    const getC = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/c');

    const c = s.consumer();
    c.run(() => auth.queries.login.execute({ body: {} }));
    await s.settle();

    const queries = [c.run(() => getA()), c.run(() => getB()), c.run(() => getC())];
    s.tick();
    await settleCascade(s, 4);
    expect(s.api.requestCount('POST', '/auth/refresh')).toBe(1);
    expect(s.api.pending().some((r) => r.path === '/auth/refresh')).toBe(true);

    s.run(() => auth.logout());
    await settleCascade(s, 40);

    expect(auth.accessToken()).toBeNull();
    expect(auth.refreshToken()).toBeNull();
    expect(auth.sessionStatus()).toBe('anonymous');
    expect(s.api.requestCount('GET', '/secure/a')).toBe(1);
    expect(s.api.requestCount('GET', '/secure/b')).toBe(1);
    expect(s.api.requestCount('GET', '/secure/c')).toBe(1);
    expect(queries.map((q) => q.loading())).toEqual([null, null, null]);

    while (s.errors.some(isStatus(401))) s.expectError(isStatus(401));
    c.destroy();
  });

  describe('a refresh that fails while the access token is still valid', () => {
    const setup = async (refreshStatus: number) => {
      const s = scenario();
      const auth = s.auth();

      s.api.protect('/secure/**');
      s.api.on('GET', '/secure/:id', ({ params }) => ({ body: { id: params['id'] } }));

      const getItem = createSecureGetQuery(
        s.clientRef,
        auth.ref,
      )<Item & { pathParams: { id: string } }>((p) => `/secure/${p.id}`);
      const c = s.consumer();
      c.run(() => auth.queries.login.execute({ body: {} }));
      await s.settle();

      for (let attempt = 0; attempt < 12; attempt++) {
        s.api.once('POST', '/auth/refresh', () => ({ status: refreshStatus, delay: 100 }));
      }
      c.run(() => auth.queries.refresh.execute({ body: {} }));
      await s.settle(50);

      return { s, auth, getItem, c };
    };

    const giveUp = async (s: { settle: (ms?: number) => Promise<void> }) => {
      for (let i = 0; i < 40; i++) await s.settle(5000);
    };

    it('keeps serving secure queries once the refresh gave up on a transient status', async () => {
      const { s, auth, getItem, c } = await setup(503);
      const id = signal('waiting');
      const query = c.run(() => getItem(withArgs(() => ({ pathParams: { id: id() } }))));

      await giveUp(s);

      expect(auth.executionState()?.state).toBe('error');
      expect(auth.isAuthenticated()).toBe(true);
      expect(query.response()).toEqual({ id: 'waiting' });

      for (const next of ['b', 'c', 'd']) {
        id.set(next);
        await s.settle(100);

        expect(query.error()).toBeNull();
        expect(query.response()).toEqual({ id: next });
        expect(s.api.requestCount('GET', `/secure/${next}`)).toBe(1);
      }

      s.expectError(isStatus(503));
      c.destroy();
    });

    it('sends nothing on the old token when the refresh is rejected and ends the session', async () => {
      const { s, auth, getItem, c } = await setup(401);
      const query = c.run(() => getItem(withArgs(() => ({ pathParams: { id: 'waiting' } }))));

      await giveUp(s);

      expect(auth.isAuthenticated()).toBe(false);
      expect(auth.sessionEndCause()).toBe('expired');
      expect(query.response()).toBeNull();
      expect(s.api.requestCount('GET', '/secure/waiting')).toBe(0);

      s.expectError(isStatus(401));
      c.destroy();
    });
  });

  describe.each(['http', 'gql'] as const)('a %s query while a token refresh retries an outage', (transport) => {
    const FIRST_ANSWER_MS = 100;

    const setup = async (options: {
      refresh: { status: number }[];
      accessTokenExpiresInMs?: number;
      revokeLoginToken?: boolean;
      onRefreshFailure?: () => void;
    }) => {
      const s = scenario();
      const auth = s.auth({
        accessTokenExpiresInMs: options.accessTokenExpiresInMs,
        refreshStrategy: 1,
        autoRetryOn401: options.revokeLoginToken,
        onRefreshFailure: options.onRefreshFailure,
      });
      const path = transport === 'http' ? '/secure/item' : '/';
      const method = transport === 'http' ? 'GET' : 'POST';

      s.api.protect(path);
      s.api.on(method, path, ({ headers }) =>
        options.revokeLoginToken && headers.get('Authorization') === `Bearer ${tokenAtLogin}`
          ? { status: 401, body: { message: 'revoked' } }
          : { body: transport === 'http' ? { id: 'a' } : { data: { id: 'a' } } },
      );

      const getItem =
        transport === 'http'
          ? createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/item')
          : createSecureGqlQueryViaPost(
              s.clientRef,
              auth.ref,
            )<Item>(gql`
              query Item {
                id
              }
            `);
      const c = s.consumer();
      c.run(() => auth.queries.login.execute({ body: {} }));
      await s.settle();
      const tokenAtLogin = auth.accessToken();

      for (const { status } of options.refresh) {
        s.api.once('POST', '/auth/refresh', () =>
          status === 200 ? tokenPair(FIRST_ANSWER_MS) : { status, delay: FIRST_ANSWER_MS },
        );
      }
      c.run(() => auth.queries.refresh.execute({ body: {} }));
      await s.settle(FIRST_ANSWER_MS / 2);

      const sentTokens = () =>
        s.api.requests.filter((r) => r.path === path).map((r) => r.headers.get('Authorization')?.slice(7));

      return { s, auth, c, sentTokens, tokenAtLogin, runItem: () => c.run(() => getItem()) };
    };

    it('goes out once with the current token after the first failed attempt, and later ones use the new token', async () => {
      const { s, auth, c, sentTokens, tokenAtLogin, runItem } = await setup({
        refresh: [{ status: 503 }, { status: 503 }, { status: 200 }],
      });
      const waiting = runItem();
      await s.settle(10);
      expect(sentTokens()).toEqual([]);
      expect(waiting.loading()).not.toBeNull();

      await s.settle(FIRST_ANSWER_MS);
      await s.settle(1);
      expect(waiting.response()).toEqual({ id: 'a' });

      c.run(() => waiting.execute());
      await s.settle(1);
      expect(sentTokens()).toEqual([tokenAtLogin, tokenAtLogin]);
      expect(s.api.requestCount('POST', '/auth/refresh')).toBe(1);

      await s.settle(2000);
      expect(s.api.requestCount('POST', '/auth/refresh')).toBe(2);
      c.run(() => waiting.execute());
      await s.settle(1);
      expect(sentTokens()).toHaveLength(3);

      for (let i = 0; i < 5; i++) await s.settle(1000);
      expect(auth.accessToken()).not.toBe(tokenAtLogin);
      expect(sentTokens()).toHaveLength(3);

      c.run(() => waiting.execute());
      await s.settle(1);
      expect(sentTokens()).toEqual([tokenAtLogin, tokenAtLogin, tokenAtLogin, auth.accessToken()]);

      c.destroy();
    });

    it('waits for the new token when the current one has expired', async () => {
      const { s, auth, c, sentTokens, tokenAtLogin, runItem } = await setup({
        refresh: [{ status: 503 }, { status: 503 }, { status: 200 }],
        accessTokenExpiresInMs: 2000,
      });
      await s.settle(3000);
      expect(auth.isAccessTokenExpired()).toBe(true);

      const query = runItem();
      await s.settle(500);
      expect(sentTokens()).toEqual([]);
      expect(query.loading()).not.toBeNull();

      for (let i = 0; i < 6; i++) await s.settle(1000);
      expect(auth.accessToken()).not.toBe(tokenAtLogin);
      expect(sentTokens()).toEqual([auth.accessToken()]);
      expect(query.response()).toEqual({ id: 'a' });

      c.destroy();
    });

    it('waits for a login that starts while the refresh retries', async () => {
      const { s, auth, c, sentTokens, tokenAtLogin, runItem } = await setup({ refresh: [{ status: 503 }] });
      await s.settle(FIRST_ANSWER_MS);

      s.api.once('POST', '/auth/login', () => tokenPair(300));
      c.run(() => auth.queries.login.execute({ body: {} }));
      await s.settle(50);
      const query = runItem();
      await s.settle(50);
      expect(sentTokens()).toEqual([]);

      for (let i = 0; i < 6; i++) await s.settle(1000);
      expect(auth.accessToken()).not.toBe(tokenAtLogin);
      expect(sentTokens()[0]).toBe(auth.accessToken());
      expect(query.response()).toEqual({ id: 'a' });

      c.destroy();
    });

    it('repeats once with the new token after a 401 for a token the server revoked', async () => {
      const { s, auth, c, sentTokens, tokenAtLogin, runItem } = await setup({
        refresh: [{ status: 503 }, { status: 503 }, { status: 200 }],
        revokeLoginToken: true,
      });
      const query = runItem();
      await s.settle(FIRST_ANSWER_MS);
      await s.settle(1);
      expect(sentTokens()).toEqual([tokenAtLogin]);
      expect(query.error()?.code).toBe(401);
      expect(s.api.requestCount('POST', '/auth/refresh')).toBe(1);

      for (let i = 0; i < 10; i++) await s.settle(1000);
      expect(auth.accessToken()).not.toBe(tokenAtLogin);
      expect(sentTokens()).toEqual([tokenAtLogin, auth.accessToken()]);
      expect(query.response()).toEqual({ id: 'a' });
      expect(query.error()).toBeNull();
      expect(query.loading()).toBeNull();
      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.sessionEndCause()).toBeNull();
      expect(s.api.requestCount('POST', '/auth/refresh')).toBe(3);

      s.expectError(isStatus(401));
      c.destroy();
    });

    it.each([
      { session: 'kept by onRefreshFailure', onRefreshFailure: () => undefined, errorCode: 401, endCause: null },
      { session: 'ended by default', onRefreshFailure: undefined, errorCode: undefined, endCause: 'expired' },
    ])(
      'settles after a 401 for a revoked token when the refresh is then rejected, session $session',
      async ({ onRefreshFailure, errorCode, endCause }) => {
        const { s, auth, c, sentTokens, tokenAtLogin, runItem } = await setup({
          refresh: [{ status: 503 }, { status: 400 }],
          revokeLoginToken: true,
          onRefreshFailure,
        });
        const query = runItem();
        await s.settle(FIRST_ANSWER_MS);
        await s.settle(1);
        expect(query.error()?.code).toBe(401);

        for (let i = 0; i < 10; i++) await s.settle(1000);
        expect(sentTokens()).toEqual([tokenAtLogin]);
        expect(query.error()?.code).toBe(errorCode);
        expect(query.response()).toBeNull();
        expect(query.loading()).toBeNull();
        expect(auth.sessionEndCause()).toBe(endCause);
        expect(s.api.requestCount('POST', '/auth/refresh')).toBe(2);
        expect(s.api.pending()).toEqual([]);

        s.expectError(isStatus(401));
        s.expectError(isStatus(400));
        c.destroy();
      },
    );

    it('leaves no watcher on the auth provider behind after it was sent', async () => {
      const { s, auth, c, sentTokens, runItem } = await setup({ refresh: [{ status: 503 }, { status: 200 }] });
      const sources = [auth.accessToken, auth.executionState, auth.latestExecutedQuery];
      const watchers = () => sources.map((source) => liveConsumerCount(source));
      const query = runItem();
      await s.settle(FIRST_ANSWER_MS);
      await s.settle(1);
      const afterFirstSend = watchers();

      for (let i = 0; i < 5; i++) await s.settle(1000);

      for (let round = 0; round < 3; round++) {
        s.api.once('POST', '/auth/refresh', () => ({ status: 503, delay: FIRST_ANSWER_MS }));
        s.api.once('POST', '/auth/refresh', () => tokenPair(FIRST_ANSWER_MS));
        c.run(() => auth.queries.refresh.execute({ body: {} }));
        await s.settle(FIRST_ANSWER_MS / 2);
        c.run(() => query.execute());
        for (let i = 0; i < 5; i++) await s.settle(1000);
        expect(sentTokens()).toHaveLength(round + 2);
      }

      expect(watchers()).toEqual(afterFirstSend);
      c.destroy();
    });
  });

  describe.each(['http', 'gql'] as const)('a %s query when a login fails with a 503', (transport) => {
    const LOGIN_ANSWER_MS = 100;

    const setup = () => {
      const s = scenario();
      const auth = s.auth();
      const path = transport === 'http' ? '/secure/item' : '/';
      const method = transport === 'http' ? 'GET' : 'POST';

      s.api.protect(path);
      s.api.on(method, path, () => ({ body: transport === 'http' ? { id: 'a' } : { data: { id: 'a' } } }));

      const getItem =
        transport === 'http'
          ? createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/item')
          : createSecureGqlQueryViaPost(
              s.clientRef,
              auth.ref,
            )<Item>(gql`
              query Item {
                id
              }
            `);
      const c = s.consumer();

      const startFailingLogin = async () => {
        s.api.once('POST', '/auth/login', () => ({ status: 503, delay: LOGIN_ANSWER_MS }));
        c.run(() => auth.queries.login.execute({ body: {} }));
        await s.settle(LOGIN_ANSWER_MS / 2);
      };

      const sentTokens = () =>
        s.api.requests.filter((r) => r.path === path).map((r) => r.headers.get('Authorization')?.slice(7));

      return { s, auth, c, startFailingLogin, sentTokens, runItem: () => c.run(() => getItem()) };
    };

    it('runs with the valid token it still holds', async () => {
      const { s, auth, c, startFailingLogin, sentTokens, runItem } = setup();
      c.run(() => auth.queries.login.execute({ body: {} }));
      await s.settle();
      const heldToken = auth.accessToken();

      await startFailingLogin();
      const duringLogin = runItem();
      await s.settle(10);
      expect(sentTokens()).toEqual([]);

      await s.settle(LOGIN_ANSWER_MS);
      await s.settle(1);
      expect(auth.queries.login.snapshot()?.error()?.code).toBe(503);
      expect(auth.accessToken()).toBe(heldToken);
      expect(duringLogin.error()).toBeNull();
      expect(duringLogin.response()).toEqual({ id: 'a' });
      expect(sentTokens()).toEqual([heldToken]);

      c.run(() => duringLogin.execute());
      await s.settle(1);
      expect(duringLogin.error()).toBeNull();
      expect(duringLogin.response()).toEqual({ id: 'a' });
      expect(sentTokens()).toEqual([heldToken, heldToken]);

      s.expectError(isStatus(503));
      c.destroy();
    });

    it('ends in the error of the login when no token is held', async () => {
      const { s, auth, c, startFailingLogin, sentTokens, runItem } = setup();

      await startFailingLogin();
      const duringLogin = runItem();
      await s.settle(10);
      expect(duringLogin.loading()).not.toBeNull();

      await s.settle(LOGIN_ANSWER_MS);
      await s.settle(1);
      const afterLogin = runItem();
      await s.settle(1);

      expect(auth.accessToken()).toBeNull();
      for (const query of [duringLogin, afterLogin]) {
        expect(query.error()?.code).toBe(503);
        expect(query.loading()).toBeNull();
        expect(query.response()).toBeNull();
      }
      expect(sentTokens()).toEqual([]);

      s.expectError(isStatus(503));
      c.destroy();
    });
  });

  it('does not pile up watchers on the auth provider with every wait for a refresh', async () => {
    const s = scenario();
    const auth = s.auth();

    s.api.protect('/secure/**');
    s.api.on('GET', '/secure/:id', ({ params }) => ({ body: { id: params['id'] } }));

    const getItem = createSecureGetQuery(s.clientRef, auth.ref)<Item>('/secure/a');
    const c = s.consumer();
    c.run(() => auth.queries.login.execute({ body: {} }));
    await s.settle();

    const query = c.run(() => getItem());
    await s.settle();

    const waitForRefresh = async () => {
      s.api.once('POST', '/auth/refresh', () => tokenPair(100));
      c.run(() => auth.queries.refresh.execute({ body: {} }));
      await s.settle(50);
      query.execute();
      await settleCascade(s);
      expect(query.response()).toEqual({ id: 'a' });
    };

    const watchers = () =>
      [auth.accessToken, auth.executionState, auth.latestExecutedQuery].map((source) => liveConsumerCount(source));

    await waitForRefresh();
    const afterFirstWait = watchers();

    for (let round = 0; round < 3; round++) await waitForRefresh();

    expect(s.api.requestCount('GET', '/secure/a')).toBe(5);
    expect(watchers()).toEqual(afterFirstWait);

    c.destroy();
  });
});

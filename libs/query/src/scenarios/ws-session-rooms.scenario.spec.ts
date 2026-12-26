import { createWebSocketClient } from '../index';
import { createWebSocketTestDouble } from '@ethlete/query/testing';
import { describe, expect, it } from 'vitest';
import { Scenario, useScenario } from './harness';

let socketCounter = 0;

describe('ws scenario: rooms and reconnects across a session change', () => {
  const scenario = useScenario({ clientOptions: { keepUnusedFor: 0 } });

  const boot = (s: Scenario) => {
    const auth = s.auth();
    const double = createWebSocketTestDouble();
    const client = createWebSocketClient({
      name: `ws-session-rooms-${socketCounter++}`,
      url: 'ws://localhost',
      io: double.io,
      authProvider: auth.ref,
    });
    const instance = s.run(() => client.inject());
    const shell = s.consumer();
    const login = () => {
      shell.run(() => auth.queries.login.execute({ body: {} }));
      s.tick();
    };

    return { auth, double, instance, shell, login };
  };

  it('re-joins the room of the app shell after a login, although a page held the same room while logged out', () => {
    const s = scenario();
    const { auth, double, instance, shell, login } = boot(s);

    login();
    double.serverConnect();
    const shellRoom = shell.run(() => instance.joinRoom('lobby'));

    auth.logout();
    s.tick();
    double.serverConnect();

    const publicPage = s.consumer();
    publicPage.run(() => instance.joinRoom('lobby'));
    publicPage.destroy();
    const lastBeforeLogin = double.delivered().at(-1);

    login();
    double.serverConnect();
    double.serverSend({ room: 'lobby', event: 'score', data: 1 });

    expect(shellRoom()?.latestMessage()?.data).toBe(1);
    expect(lastBeforeLogin).toEqual({ event: 'leave-room', data: 'lobby' });

    shell.destroy();
  });

  it('connects once for a login that lands while a rejected anonymous handshake waits for its retry', () => {
    const s = scenario();
    const { double, shell, login } = boot(s);

    s.tick();
    double.serverRejectHandshake();
    s.tick(500);

    login();
    const connectCalls = double.state().connectCalls;
    s.tick(5000);

    expect(double.state().connectCalls).toBe(connectCalls);

    double.serverConnect();
    shell.destroy();
  });
});

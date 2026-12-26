import { HttpHeaders } from '@angular/common/http';
import { effect, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  filter,
  map,
  merge,
  NEVER,
  Observable,
  race,
  Subscription,
  switchMap,
  take,
  takeWhile,
  tap,
  timer,
} from 'rxjs';
import { AnyBearerAuthProvider } from '../auth';
import { isRefreshRetrying } from '../auth/internal';
import { createQueryExecutionAborter } from './internal/query-execution-aborter';
import { AnyQuerySnapshot, QueryArgs, RequestArgs } from './query';
import { QueryDependencies } from './query-dependencies';
import { invalidStateInsideSecureExecuteFactory, tokensNotAvailableInsideAuthAndExec } from './query-errors';
import { InternalQueryExecute, QueryExecuteArgs } from './query-execute';
import { resolveQueryHeaders } from './query-headers';
import {
  circularQueryDependencyChecker,
  recordExecutionArgs,
  resetExecuteState,
  setupQueryExecuteState,
  skipParkedExecution,
} from './query-execute-utils';
import { QueryState } from './query-state';

const AUTH_HEADER = 'Authorization';

/**
 * How long a request waits for the refresh of an expired access token before it sends the expired one
 * anyway. Nothing guarantees the refresh arrives - the refresh token can be spent, and the request can
 * fail or never come back - and a request that 401s and retries beats one that never goes out.
 */
const EXPIRED_TOKEN_WAIT_MS = 5000;

export type SecureExecuteFactoryOptions<TArgs extends QueryArgs> = {
  authProvider: AnyBearerAuthProvider;
  deps: QueryDependencies;
  state: QueryState<TArgs>;
  route?: unknown;
  /**
   * Whether the query runs itself rather than only on an explicit `execute()` - the same condition
   * `maybeExecute` and the `withArgs` feature use. Only those are re-run once a new session starts;
   * re-firing a mutation on the next login would repeat it behind the user's back.
   */
  autoExecutes: boolean;

  /**
   * Hands the execution over to the concrete query implementation. `executeArgs.args.headers` is a
   * provider function, not resolved headers - it must be passed through to the repository as-is, or
   * the request freezes the access token it was first built with.
   */
  transformAuthAndExec: (
    executeArgs: QueryExecuteArgs<TArgs> & { args: RequestArgs<TArgs> },
    executeState: ReturnType<typeof setupQueryExecuteState>,
  ) => void;
};

export const createSecureExecuteFactory = <TArgs extends QueryArgs>(
  options: SecureExecuteFactoryOptions<TArgs>,
): InternalQueryExecute<TArgs> => {
  const executeState = setupQueryExecuteState();
  const circularChecker = circularQueryDependencyChecker(options.route);
  const aborter = createQueryExecutionAborter(options.state);

  let authQuerySubscription = Subscription.EMPTY;
  let tokenRefreshSubscription = Subscription.EMPTY;
  let tokenWaitSubscription = Subscription.EMPTY;
  let sessionRestartSubscription = Subscription.EMPTY;

  let hasExecuted = false;
  let lastExecuteArgs: QueryExecuteArgs<TArgs> | undefined;

  /** The access token the last request went out with - what the 401 retry below compares against. */
  let lastRequestedWithToken: string | null = null;

  const error$ = toObservable(options.state.error, { injector: options.deps.injector });

  // `toObservable` keeps its effect until the injector is destroyed, so every wait of a long-lived
  // query would leave its watchers behind.
  const watchSignal = <T>(source: () => T) =>
    new Observable<T>((subscriber) => {
      const watcher = effect(
        () => {
          const value = source();

          untracked(() => subscriber.next(value));
        },
        { injector: options.deps.injector },
      );

      return () => watcher.destroy();
    });

  const cancelPending = () => {
    authQuerySubscription.unsubscribe();
    authQuerySubscription = Subscription.EMPTY;
    tokenRefreshSubscription.unsubscribe();
    tokenRefreshSubscription = Subscription.EMPTY;
    tokenWaitSubscription.unsubscribe();
    tokenWaitSubscription = Subscription.EMPTY;
    sessionRestartSubscription.unsubscribe();
    sessionRestartSubscription = Subscription.EMPTY;
  };

  const reset = () => {
    cancelPending();
    resetExecuteState({
      executeState,
      executeOptions: { deps: options.deps, state: options.state },
    });
  };

  // A logout tears down the secure entries in the repository, but the query object holding one keeps
  // its own `response`/`error` signals - so without this a component still mounted after logout goes
  // on rendering the previous user's data until something calls `reset()` by hand.
  //
  // Resetting alone leaves it idle for good though: a self-executing query runs once, at creation,
  // and nothing runs it again - so anything still mounted across a logout has to be re-armed for
  // the next session. That re-arm waits on the token instead of re-running here: `logout()` clears
  // `latestExecutedQuery` and `executionState` only *after* emitting this event, so everything read
  // synchronously still describes the session that just ended.
  options.deps.client.repository.events$
    .pipe(
      filter((event) => event.type === 'unbind-all-secure'),
      takeUntilDestroyed(options.deps.destroyRef),
    )
    .subscribe(() => {
      const shouldRestart = hasExecuted && options.autoExecutes;
      const restartArgs = lastExecuteArgs;

      reset();

      if (!shouldRestart) return;

      sessionRestartSubscription = watchSignal(options.authProvider.accessToken)
        .pipe(
          filter(Boolean),
          take(1),
          tap(() => exec(restartArgs)),
        )
        .subscribe();
    });

  const endsInAuthError = (authQuery: AnyQuerySnapshot) => {
    const authError = authQuery.error();

    if (!authError) return false;

    return !authError.retryState.retry || !options.authProvider.accessToken();
  };

  const canSendDuringRefreshRetry = () =>
    isRefreshRetrying(options.authProvider) &&
    !!options.authProvider.accessToken() &&
    !options.authProvider.isAccessTokenExpired();

  const error = (query: AnyQuerySnapshot) => {
    const state = options.state;

    // `state.error` is derived from `state.rawResponse`, so a write to the response resets an
    // error set before it. Clear the response first.
    state.rawResponse.set(null);
    state.error.set(query.error());
    state.loading.set(null);
    state.latestHttpEvent.set(null);
    state.args.set(null);
  };

  const authAndExec = (executeArgs: QueryExecuteArgs<TArgs>) => {
    const args = executeArgs.args;

    const headerProvider = () => {
      const accessToken = options.authProvider.accessToken();
      const baseHeaders = resolveQueryHeaders(args?.headers) ?? new HttpHeaders();

      if (!accessToken) {
        throw tokensNotAvailableInsideAuthAndExec();
      }

      if (!baseHeaders.has(AUTH_HEADER)) {
        return baseHeaders.set(AUTH_HEADER, `Bearer ${accessToken}`);
      }

      return baseHeaders;
    };

    const accessToken = options.authProvider.accessToken();
    if (!accessToken) {
      throw tokensNotAvailableInsideAuthAndExec();
    }

    lastRequestedWithToken = accessToken;

    options.transformAuthAndExec(
      {
        ...executeArgs,
        args: {
          ...(args ?? {}),
          headers: headerProvider,
        } as RequestArgs<TArgs>,
      },
      executeState,
    );
  };

  // The auth query completing and the access token being populated happen on two
  // different reactive timelines: the token is set by a separate token-extraction
  // effect (see `setupBearerQueryRegistry`), and for cross-client / secure auth
  // queries the completion is delivered through several nested `toObservable` hops.
  // Calling `authAndExec` purely because the auth query is "done" therefore races
  // the token and can run while it is still null. Gate on the token signal instead:
  // execute immediately if it is already available, otherwise wait for it.
  //
  // A token that is present but already expired is no better than a missing one: it can only earn a
  // 401, and the refresh that answers that 401 is the one already in flight (a token seed hands over
  // an expired access token, and the refresh query's schedule fires on it at once). Waiting for it
  // spends one round trip instead of two.
  const authAndExecWhenTokenReady = (executeArgs: QueryExecuteArgs<TArgs>) => {
    const tokenAtWait = options.authProvider.accessToken();

    if (tokenAtWait && !options.authProvider.isAccessTokenExpired()) {
      authAndExec(executeArgs);

      return;
    }

    // The query is on its way out, not idle - without this a consumer renders an empty state for as
    // long as the wait lasts.
    options.state.loading.set({ executeTime: Date.now(), progress: null });

    tokenWaitSubscription.unsubscribe();
    tokenWaitSubscription = race(
      watchSignal(options.authProvider.accessToken).pipe(filter((token) => !!token && token !== tokenAtWait)),
      tokenAtWait ? timer(EXPIRED_TOKEN_WAIT_MS) : NEVER,
    )
      .pipe(
        take(1),
        tap(() => authAndExec(executeArgs)),
      )
      .subscribe();
  };

  const exec = (executeArgs?: QueryExecuteArgs<TArgs>) => {
    const execArgsWithDefaults: QueryExecuteArgs<TArgs> = {
      args: executeArgs?.args ?? options.state.args(),
      options: executeArgs?.options,
    };

    circularChecker.check(execArgsWithDefaults.args);

    hasExecuted = true;
    lastExecuteArgs = execArgsWithDefaults;

    cancelPending();
    aborter.capture();
    recordExecutionArgs(options.state, execArgsWithDefaults.args ?? null, execArgsWithDefaults.options);

    // Retrying with the token that just produced the 401 would 401 again, and that 401 asks for
    // another refresh - an endless refresh/retry loop for as long as the server keeps handing out
    // tokens it rejects. A refresh that did not change the access token is therefore not a reason to
    // retry; the subscription stays open, so a later one that does change it still is.
    //
    // The error landing is a trigger of its own: a refresh can complete before this query's 401 has
    // even come back (which is also why that 401 must not start another refresh - see
    // withRefreshQuery's 401 handling), and the refresh emission alone would find no error to act
    // on. Emissions of the error this execution armed with are not landings, only replays.
    const errorAtArm = options.state.error();

    tokenRefreshSubscription = merge(
      options.authProvider.afterTokenRefresh$,
      error$.pipe(filter((landedError) => landedError !== errorAtArm)),
    )
      .pipe(
        filter(() => {
          const currentError = options.state.error();
          return currentError?.code === 401 && options.authProvider.accessToken() !== lastRequestedWithToken;
        }),
        take(1),
        tap(() => exec(execArgsWithDefaults)),
        takeUntilDestroyed(options.deps.destroyRef),
      )
      .subscribe();

    // `setTokens()` seeds an auth session from outside the query registry (an SSO/OIDC callback, a
    // native shell) - no query ever runs for `latestExecutedQuery` to report, so a successful token
    // seed is treated as an auth query that already resolved.
    if (options.authProvider.executionState()?.type === 'tokenSeed') {
      authAndExecWhenTokenReady(execArgsWithDefaults);

      return;
    }

    if (canSendDuringRefreshRetry()) {
      authAndExec(execArgsWithDefaults);

      return;
    }

    const latestQuery = options.authProvider.latestExecutedQuery();
    const authQuery = latestQuery?.snapshot;

    // This might happen if a secure query gets executed while the auth query has just been created.
    // This is due to the fact that the query state is being synced with the state inside the http request using effect.
    const isAuthQueryFreshlyExecuted = authQuery?.lastTimeExecutedAt() === null;

    if (!authQuery || authQuery.loading() || isAuthQueryFreshlyExecuted) {
      options.state.loading.set({ executeTime: Date.now(), progress: null });

      const latestExecutedQuery$ = watchSignal(options.authProvider.latestExecutedQuery).pipe(
        switchMap((latestQuery) => {
          if (!latestQuery) return EMPTY;
          const query = latestQuery.snapshot;

          const settled$ = watchSignal(query.isAlive).pipe(
            filter((isAlive) => !isAlive),
            filter(() => !!query.error() || !!query.response()),
            take(1),
            // The provider applies a settled auth query's tokens in its own effect, which may run
            // after this one; without this a query waiting on a refresh sends the token it replaces.
            switchMap(() =>
              watchSignal(options.authProvider.executionState).pipe(
                filter((state) => state?.state !== 'loading'),
                take(1),
              ),
            ),
          );
          const refreshRetrying$ = watchSignal(canSendDuringRefreshRetry).pipe(filter(Boolean));

          return merge(settled$, refreshRetrying$).pipe(
            take(1),
            map(() => query),
          );
        }),
        tap((query) => {
          if (endsInAuthError(query)) {
            error(query);
          } else {
            authAndExecWhenTokenReady(execArgsWithDefaults);
          }
        }),
        // Stop at the first auth query that hands a session over. Every later one is a token refresh,
        // which settles before its tokens are applied - re-running here would send the token that just
        // expired; `afterTokenRefresh$` above is what re-runs a query after a refresh. A *failed* auth
        // query keeps the wait open, so a query that mounted during a failed auto-login still runs
        // once the user logs in for real.
        takeWhile(endsInAuthError),
      );

      // A `setTokens()` call that lands while this is already waiting (e.g. the SSO redirect
      // resolves after this secure query mounted) never touches `latestExecutedQuery` either -
      // wake up on `executionState` becoming a token seed too.
      const tokenSeed$ = watchSignal(options.authProvider.executionState).pipe(
        filter((state) => state?.type === 'tokenSeed'),
        take(1),
        tap(() => authAndExecWhenTokenReady(execArgsWithDefaults)),
      );

      authQuerySubscription = merge(latestExecutedQuery$, tokenSeed$).subscribe();
    } else if (endsInAuthError(authQuery)) {
      error(authQuery);
    } else if (authQuery.response() || authQuery.error()) {
      authAndExecWhenTokenReady(execArgsWithDefaults);
    } else {
      throw invalidStateInsideSecureExecuteFactory();
    }
  };

  const untrackedExec = (executeArgs?: QueryExecuteArgs<TArgs>) =>
    untracked(() => {
      if (skipParkedExecution(options.state, executeArgs?.args ?? options.state.args(), options.route)) return false;

      exec(executeArgs);

      return true;
    });

  untrackedExec['reset'] = () => untracked(reset);
  untrackedExec['abort'] = () => aborter.abort(cancelPending);
  untrackedExec['aborted$'] = aborter.aborted$;
  untrackedExec['currentRepositoryKey'] = executeState.previousKey.asReadonly();

  return untrackedExec;
};

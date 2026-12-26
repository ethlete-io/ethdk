import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  HttpEvent,
  HttpEventType,
  HttpHeaders,
  HttpProgressEvent,
  HttpResponse,
} from '@angular/common/http';
import { ErrorHandler, Signal, signal } from '@angular/core';
import {
  Observable,
  Subject,
  Subscription,
  catchError,
  defer,
  of,
  retry,
  switchMap,
  tap,
  throwError,
  timer,
} from 'rxjs';
import {
  isQueryDevtoolsRequestInterceptionEnabled,
  resolveQueryDevtoolsFault,
  resolveQueryDevtoolsMock,
} from '../devtools/query-devtools-hook';
import { buildTimestampFromSeconds } from './internal/request-route';
import { QueryArgs, RequestArgs, ResponseType } from './query';
import { extractExpiresInSeconds } from './query-cache-utils';
import { CacheAdapterFn } from './query-client';
import { CreateQueryCreatorOptions, QueryMethod } from './query-creator';
import { QueryErrorResponse, createQueryErrorResponse } from './query-error-response';
import { QueryHeadersInput, resolveQueryHeaders } from './query-headers';
import { IS_QUERY_REQUEST } from './query-http-context';
import { QueryRepositoryDependencies } from './query-repository';
import { hasDefaultQueryRetry, runDefaultQueryRetry } from './query-error-parsing';
import {
  isIdempotentQueryMethod,
  shouldRetryRequest,
  ShouldRetryRequestFn,
  ShouldRetryRequestOptions,
} from './query-retry-utils';

export const SPEED_BUFFER_TIME_IN_MS = 2000;

export type HttpRequestTransferCacheConfig =
  | boolean
  | {
      includeHeaders?: string[];
    };

export type HttpRequestResponseType = 'json' | 'text' | 'blob' | 'arraybuffer';

export type CreateHttpRequestDependencies = {
  /** The http client instance to use for the request */
  httpClient: HttpClient;

  /** The error handler instance to use for the request */
  ngErrorHandler: ErrorHandler;
};

export type CreateHttpRequestOptions<TArgs extends QueryArgs> = {
  /** The HTTP method of the request */
  method: QueryMethod;

  /**
   * The full path of the request
   * @example 'https://api.example.com/v1/users'
   */
  fullPath: string;

  /** The data of the request */
  args?: RequestArgs<TArgs> | null;

  /** The dependencies of the request */
  dependencies: QueryRepositoryDependencies;

  /** The client options of the request */
  clientOptions?: CreateQueryCreatorOptions;

  /** Display name of the owning query client. Scopes devtools fault injection, which is armed per client. */
  clientName?: string;

  /** Base URL of the owning query client, so a devtools mock pattern is matched against the route. */
  clientBaseUrl?: string;

  /**
   * Headers configured on the query client, applied to every request it makes. Per-request
   * `args.headers` are merged on top and win per header name.
   *
   * @see CreateQueryClientConfigOptions.headers
   */
  clientHeaders?: QueryHeadersInput;

  /**
   * The cache adapter function to use for the request
   * @default extractExpiresInSeconds()
   */
  cacheAdapter?: CacheAdapterFn;

  /**
   * The retry function to use for the request
   * @default the `withDefaultRetry()` policy, or no retry at all without that client feature
   */
  retryFn?: ShouldRetryRequestFn;

  /**
   * Whether `retryFn` is a policy somebody configured. Without one, `error.retryState` falls back to the
   * built-in classification of transient failures.
   * @default `true` when `retryFn` is set
   */
  hasRetryPolicy?: boolean;

  /**
   * Whether sending the request again is safe, handed to `retryFn` as `idempotent`.
   * @default `false` for a `POST` or `PATCH`, `true` for every other method
   */
  idempotent?: boolean;
};

export type HttpRequestLoadingState = {
  /** The time when the request was executed in ms */
  executeTime: number;

  /** The progress of the request. Null if reportProgress is false or progress is not available / unsupported */
  progress: HttpRequestLoadingProgressState | null;
};

export type HttpRequestLoadingProgressState = {
  /** The total number of bytes to be transferred */
  total: number;

  /** The number of bytes transferred */
  loaded: number;

  /** The percentage of the transfer that is completed */
  percentage: number;

  /** The speed of the transfer in bytes per second */
  speed: number | null;

  /** The estimated remaining time in milliseconds */
  remainingTime: number | null;
};

/**
 * A retry the request has scheduled and is waiting out. Present only during the backoff itself - the
 * attempt that follows clears it - which is what lets a slow request be told apart from one that is
 * sitting out a delay.
 */
export type HttpRequestRetryState = {
  /** The attempt the backoff leads up to, 1-based: the first retry is attempt 2. */
  attempt: number;

  /** The delay the retry policy asked for, in ms. */
  delayMs: number;

  /** When the attempt starts, as a timestamp. */
  startsAt: number;

  /** The status of the response that caused the retry, or 0 when the request never reached the server. */
  status: number;
};

/**
 * Advanced request internals. **Not part of the general public contract** - do not build
 * application logic on top of these.
 */
export type HttpRequestSubtle<TArgs extends QueryArgs> = {
  /**
   * Adopts a response this request never made itself - the same request settled in another tab and
   * its result arrived over the multi-tab sync channel.
   *
   * Deliberately silent: it writes the state signals but emits nothing on {@link HttpRequest.events$}
   * (and leaves {@link HttpRequest.currentEvent} alone), because that stream means "this request
   * settled over HTTP". The repository's `request-success` event - which is what broadcasts in the
   * first place - hangs off it, so emitting here would bounce the response back and forth between
   * tabs forever. The cost is that event-driven features (`withSuccessHandling`, `withLogging`) stay
   * quiet for shared responses; everything signal-driven updates as usual.
   *
   * `loading` is left untouched: the caller is responsible for not applying over an in-flight
   * request, and clearing it here would claim a request finished when it has not.
   */
  applyExternalResponse: (options: { body: ResponseType<TArgs>; expiresAt: number | null }) => void;

  /**
   * When this request last adopted a response from another tab, or `null` if it never did. Read by the
   * query devtools to show which entries are being kept up to date from elsewhere.
   */
  lastExternalResponseAt: Signal<number | null>;

  /**
   * Adopts a response from a previous session, read back from the client's persisted store while this
   * request is on its way - so a reload (or a cold start with no network) renders the last known data
   * instead of an empty loading state.
   *
   * Silent for the same reason as {@link applyExternalResponse}: `events$` means "this request settled
   * over HTTP", and the repository's `request-success` hangs off it, so emitting here would both
   * re-persist and broadcast a disk read.
   *
   * Unlike `applyExternalResponse` it leaves {@link HttpRequest.error} alone. Hydration commonly
   * happens *after* the request it revalidates with has already failed - that is the offline case - and
   * clearing the error there would report a failed revalidation as a success.
   */
  applyPersistedResponse: (options: { body: ResponseType<TArgs>; expiresAt: number | null }) => void;

  /**
   * When this request adopted a response from the persisted store, or `null` if it never did. Read by
   * the query devtools to show which entries are showing data from a previous session.
   */
  lastPersistedResponseAt: Signal<number | null>;

  /**
   * The headers this request sends, resolved the way an execution resolves them: the client's headers
   * with the per-request ones merged on top. Read by the query devtools to export a request that can be
   * replayed outside the app.
   *
   * Throws whatever a header provider function throws - a secure query's provider, for one, requires an
   * access token to be available.
   */
  resolveHeaders: () => HttpHeaders | undefined;

  /**
   * The headers the most recent attempt actually went out with. Unlike {@link resolveHeaders} it
   * does not re-resolve the header providers, so after a token refresh it still reports the token
   * the request was sent with. `undefined` until the first execution.
   */
  lastSentHeaders: () => HttpHeaders | undefined;

  /**
   * How many HTTP attempts the current execution has made, counting from 1. Anything above that is the
   * retry policy having fired. Reset by the next execution, so it keeps reading `3` after a request
   * that took three attempts to succeed.
   */
  attempts: Signal<number>;

  /** The retry currently being waited out, or `null` when none is. @see HttpRequestRetryState */
  retryState: Signal<HttpRequestRetryState | null>;

  /**
   * How long the last settled execution took, measured from the `execute()` that started it - so it
   * covers every attempt and the backoff between them, not just the last round trip. `null` until one
   * has settled, and untouched by a response adopted from another tab or from disk, neither of which
   * this request spent any time on.
   */
  lastDurationMs: Signal<number | null>;

  /**
   * Cancels what the request currently has in flight - including a retry it is waiting out - without
   * tearing it down: the response, error and freshness window it already holds are kept, and a later
   * {@link HttpRequest.execute} runs as usual. Returns whether anything was in flight.
   *
   * What an entry retained without consumers does, so a revalidation nobody is waiting for stops
   * instead of retrying into an empty room.
   */
  abort: () => boolean;

  /** Ends the freshness window of the response it holds, so the next `allowCache` execution sends the request. */
  markStale: () => void;

  /**
   * Replaces the response every query bound to this request shows, without an event and without touching
   * its freshness. What `withOptimisticUpdate` writes and rolls back.
   */
  setResponse: (body: ResponseType<TArgs> | null) => void;
};

export type HttpRequest<TArgs extends QueryArgs> = {
  /** The HTTP method of the request. */
  method: QueryMethod;

  /** The full URL of the request (base + path + query params). */
  url: string;

  /**
   * The args this request was built from - the resolved path params, query params, body and headers
   * behind {@link HttpRequest.url}. Read by the query devtools to show what a query actually sent.
   */
  args: RequestArgs<TArgs> | null;

  /**
   * Executes the request.
   *
   * `force` runs it even when one is already in flight (the in-flight one is cancelled) or the
   * cached response is still fresh - used by `refreshQueriesInUse` after something outside the
   * request changed, such as a client-level header.
   */
  execute: (options?: { allowCache?: boolean; force?: boolean }) => boolean;

  /** Destroys the request (cancels it if in progress) */
  destroy: () => boolean;

  /** The loading state of the request */
  loading: Signal<HttpRequestLoadingState | null>;

  /** The error state of the request */
  error: Signal<QueryErrorResponse | null>;

  /** The response state of the request */
  response: Signal<ResponseType<TArgs> | null>;

  /** The current event of the request */
  currentEvent: Signal<RequestHttpEvent<TArgs> | null>;

  /**
   * A discrete stream of every event of this request, emitted synchronously at the moment the
   * event is processed (including the terminal Response / error event). Unlike the `currentEvent`
   * signal, this never coalesces or gets reset, so consumers cannot miss a transition. Completes
   * when the request is destroyed.
   */
  events$: Observable<RequestHttpEvent<TArgs>>;

  /**
   * Whether the request is stale or not aka the cache header has expired.
   *
   * This is a plain getter function (evaluated on each call), not a reactive signal, because
   * staleness depends on wall-clock time rather than on any tracked signal.
   */
  isStale: () => boolean;

  /**
   * The timestamp (ms) at which the cached response goes stale, or `null` when the request is not
   * cacheable / has no freshness window. Exposed for devtools freshness countdowns.
   */
  expiresAt: Signal<number | null>;

  /** Advanced request internals. */
  subtle: HttpRequestSubtle<TArgs>;
};

/**
 * The `statusText` of a response the devtools served instead of sending the request. It is what a log, a
 * network-less error and a copied report all read, so it has to say where the response came from.
 */
const MOCKED_STATUS_TEXT = 'Served by the query devtools';

/** A custom error event since the Angular http client does not provide a specific event for errors */
export type HttpErrorEvent = {
  type: 'error';
  error: QueryErrorResponse;

  /**
   * Whether this error is a devtools fault the panel armed, rather than a real server failure - the
   * fact `lastResponseWasFaulted` (`query-devtools-stats.ts`) is built from.
   */
  faulted?: boolean;
};

/**
 * A custom event marking an execution that was cancelled before it produced a response or an error -
 * the entry was evicted, unbound by a logout, or retained without consumers. Terminal for that
 * execution: everything the request already held is kept and a later `execute()` runs as usual.
 */
export type HttpCancelEvent = {
  type: 'cancel';
};

export type RequestHttpEvent<TArgs extends QueryArgs> =
  HttpEvent<ResponseType<TArgs>> | HttpErrorEvent | HttpCancelEvent;

export const createHttpRequest = <TArgs extends QueryArgs>(options: CreateHttpRequestOptions<TArgs>) => {
  let currentStreamSubscription = Subscription.EMPTY;
  let lastSentHeaders: HttpHeaders | undefined;

  const { args, clientOptions, dependencies } = options;

  const currentEvent = signal<RequestHttpEvent<TArgs> | null>(null);
  const event$ = new Subject<RequestHttpEvent<TArgs>>();
  const loading = signal<HttpRequestLoadingState | null>(null);
  const error = signal<QueryErrorResponse | null>(null);
  const response = signal<ResponseType<TArgs> | null>(null);

  const lastLoadEventTime = signal(0);
  const lastLoadEventAmount = signal(0);
  const lastExecuteTime = signal(0);
  const expiresIn = signal<number | null>(null);
  const attempts = signal(1);
  const retryState = signal<HttpRequestRetryState | null>(null);
  const idempotent = options.idempotent ?? isIdempotentQueryMethod(options.method);
  const lastDurationMs = signal<number | null>(null);

  // Set at the top of every `sendWithFaults` attempt (including unfaulted ones), so it always reflects
  // whichever attempt most recently settled - not just the first one, or a stale earlier attempt's fault.
  let lastAttemptFaulted = false;

  // NOTE: This must be a plain function, not a `computed`. The freshness check compares against
  // `Date.now()`, which is not reactive, so a memoized computed would only ever recompute when
  // `expiresIn` changes - once it evaluated to `false` (fresh) it would stay `false` forever, even
  // after the window elapsed, turning every `allowCache` execute into a permanent cache hit.
  const isStale = () => {
    const expiresInTs = expiresIn();

    return expiresInTs === null || expiresInTs <= Date.now();
  };

  // Resolved per attempt rather than once at creation, so a client whose headers are a function
  // reading a signal (a preview token, a tenant id) sees the current value on every re-run and retry.
  const resolveHeaders = () => {
    const clientHeaders = resolveQueryHeaders(options.clientHeaders);
    const argHeaders = resolveQueryHeaders(args?.headers);

    if (!clientHeaders) return argHeaders;
    if (!argHeaders) return clientHeaders;

    // `set` replaces every value of that name, so a per-request header fully overrides the
    // client-level one instead of being appended next to it.
    return argHeaders.keys().reduce((merged, key) => merged.set(key, argHeaders.getAll(key) ?? []), clientHeaders);
  };

  const send = (headers: HttpHeaders | undefined) =>
    dependencies.httpClient.request(options.method, options.fullPath, {
      observe: 'events' as const,
      body: args?.body,
      reportProgress: clientOptions?.reportProgress,
      withCredentials: clientOptions?.withCredentials,
      transferCache: clientOptions?.transferCache,
      responseType: clientOptions?.responseType || 'json',
      headers,
      context: new HttpContext().set(IS_QUERY_REQUEST, true),
    });

  /**
   * Wraps the request in the fault the devtools have armed for this client, if any.
   *
   * Inside a `defer` so a fault is resolved per subscription rather than per execution - which is what
   * makes `retry` re-roll it, so an armed "fail the next two attempts" lets the third one through like a
   * flaky server would. Injected latency delays the attempt rather than its response, so the loading
   * state genuinely lasts that long and a retry waits it out too.
   *
   * A faulted attempt always goes through `timer`, even at zero latency: no real request can fail in the
   * same tick it was started in, and settling synchronously inside `execute()` would let an injected
   * failure land before the caller has finished wiring the request up.
   */
  /**
   * The request, or the response a devtools mock has armed for this route instead of it. A mock bypasses
   * the interceptor chain by construction - nothing is sent - so a mocked secure route never exercises
   * the token flow, which the panel says on the row.
   */
  const sendOrMock = (headers: HttpHeaders | undefined) => {
    const mock = resolveQueryDevtoolsMock({
      clientName: options.clientName ?? '',
      baseUrl: options.clientBaseUrl ?? '',
      method: options.method,
      url: options.fullPath,
    });

    if (!mock) return send(headers);

    const settle$ =
      mock.status >= 400
        ? throwError(
            () =>
              new HttpErrorResponse({
                status: mock.status,
                statusText: MOCKED_STATUS_TEXT,
                url: options.fullPath,
                error: mock.body,
              }),
          )
        : of(
            new HttpResponse<ResponseType<TArgs>>({
              body: mock.body as ResponseType<TArgs>,
              status: mock.status,
              statusText: MOCKED_STATUS_TEXT,
              url: options.fullPath,
            }),
          );

    // Through `timer` even at zero latency, for the same reason a faulted attempt is: settling
    // synchronously inside `execute()` would land the response before the caller has wired the request up.
    return timer(mock.latencyMs).pipe(switchMap(() => settle$));
  };

  const sendWithFaults = (headers: HttpHeaders | undefined) =>
    defer(() => {
      const fault = resolveQueryDevtoolsFault({
        clientName: options.clientName ?? '',
        method: options.method,
        url: options.fullPath,
      });

      lastAttemptFaulted = !!fault && fault.status !== null;

      if (!fault) return sendOrMock(headers);

      const { status } = fault;

      const attempt$ =
        status === null
          ? sendOrMock(headers)
          : throwError(
              () =>
                new HttpErrorResponse({
                  status,
                  statusText: 'Injected by the query devtools',
                  url: options.fullPath,
                  error: { message: `Injected ${status} (query devtools)` },
                }),
            );

      return timer(fault.latencyMs).pipe(switchMap(() => attempt$));
    });

  const createStream = () => {
    let headers = resolveHeaders();
    let isFirstAttempt = true;

    const source$ = defer(() => {
      if (!isFirstAttempt) headers = resolveHeaders();
      isFirstAttempt = false;
      lastSentHeaders = headers;

      return isQueryDevtoolsRequestInterceptionEnabled() ? sendWithFaults(headers) : send(headers);
    });

    return source$.pipe(
      tap((event) => updateState(event)),
      retry({
        delay: (error, retryCount) => {
          const retryOptions: ShouldRetryRequestOptions = {
            error,
            retryCount,
            method: options.method,
            idempotent,
            manual: false,
          };

          const retryResult = options.retryFn?.(retryOptions) || runDefaultQueryRetry(retryOptions);

          if (!retryResult.retry) {
            return throwError(() => error);
          }

          // rxjs counts retries from 1, so the attempt this delay leads up to is one further along.
          const attempt = retryCount + 1;

          retryState.set({
            attempt,
            delayMs: retryResult.delay,
            startsAt: Date.now() + retryResult.delay,
            status: error instanceof HttpErrorResponse ? error.status : 0,
          });

          return timer(retryResult.delay).pipe(
            tap(() => {
              retryState.set(null);
              attempts.set(attempt);
            }),
          );
        },
      }),
      catchError((e) => {
        updateErrorState(e);

        return throwError(() => e);
      }),
    );
  };

  const execute = (options?: { allowCache?: boolean; force?: boolean }) => {
    if (!options?.force && (loading() || (!isStale() && options?.allowCache))) {
      // Do not execute if there is already a request in progress or caching is allowed
      return false;
    }

    currentStreamSubscription.unsubscribe();

    lastExecuteTime.set(Date.now());
    lastLoadEventTime.set(lastExecuteTime());
    lastLoadEventAmount.set(0);

    loading.set({
      executeTime: lastExecuteTime(),
      progress: null,
    });
    error.set(null);
    expiresIn.set(null);
    attempts.set(1);
    retryState.set(null);

    const stream = createStream();

    currentStreamSubscription = stream.subscribe({
      error: () => {
        // Errors are already handled in updateErrorState via catchError
        // This empty handler prevents "unhandled error" warnings in tests
      },
    });

    return true;
  };

  const abort = () => {
    const wasActive = !currentStreamSubscription.closed;

    currentStreamSubscription.unsubscribe();
    currentStreamSubscription = Subscription.EMPTY;
    // A request stopped mid-backoff never runs the attempt it was waiting for, so leaving the state
    // set would keep a "retrying in …" readout counting down for a request that is not coming.
    retryState.set(null);
    // Nothing is on its way any more, and `execute()` refuses to run while this is set.
    loading.set(null);

    // Terminal for the execution that was in flight, so a snapshot frozen to it settles. `currentEvent`
    // stays as it is: `executionState` reads it to tell an empty `204` from a query that never ran, so
    // a cancelled revalidation must not erase the response event of the round before it.
    if (wasActive) event$.next({ type: 'cancel' });

    return wasActive;
  };

  const destroy = () => {
    const wasActive = abort();

    event$.complete();

    return wasActive;
  };

  const updateState = (event: HttpEvent<ResponseType<TArgs>>) => {
    switch (event.type) {
      case HttpEventType.Response:
        {
          loading.set(null);
          response.set(event.body);
          lastDurationMs.set(Date.now() - lastExecuteTime());

          const expiresInSeconds = options.cacheAdapter
            ? options.cacheAdapter(event.headers)
            : extractExpiresInSeconds(event.headers);
          const expiresInTimestamp = buildTimestampFromSeconds(expiresInSeconds);
          expiresIn.set(expiresInTimestamp);
        }
        break;

      case HttpEventType.UploadProgress:
      case HttpEventType.DownloadProgress:
        {
          updateLoadingState(event);
        }
        break;

      case HttpEventType.Sent:
      case HttpEventType.ResponseHeader:
      case HttpEventType.User:
        {
          // we don't care about these events
        }
        break;
    }

    currentEvent.set(event);
    event$.next(event);
  };

  // Judged as the first retry of a fresh execution, which is what a manual retry starts, so automatic
  // retries already spent on this error do not hide it.
  const manualRetryVerdict = (errorResponse: unknown, retryOptions: ShouldRetryRequestOptions) => {
    if (!(errorResponse instanceof HttpErrorResponse)) return { retry: false } as const;

    const firstRetry = { ...retryOptions, retryCount: 1, manual: true };
    const hasRetryPolicy = options.hasRetryPolicy ?? (!!options.retryFn || hasDefaultQueryRetry());

    if (!hasRetryPolicy) return shouldRetryRequest(firstRetry);

    return options.retryFn?.(firstRetry) || runDefaultQueryRetry(firstRetry);
  };

  const updateErrorState = (errorResponse: unknown) => {
    const errorRes = createQueryErrorResponse(errorResponse, {
      retryCount: attempts() - 1,
      retryFn: (retryOptions) => manualRetryVerdict(errorResponse, retryOptions),
      method: options.method,
      idempotent,
    });

    error.set(errorRes);
    loading.set(null);
    lastDurationMs.set(Date.now() - lastExecuteTime());

    const errorEvent: HttpErrorEvent = { type: 'error', error: errorRes, faulted: lastAttemptFaulted };
    currentEvent.set(errorEvent);
    event$.next(errorEvent);

    if (clientOptions?.reportErrors !== false) {
      options.dependencies.ngErrorHandler.handleError(errorRes.raw);
    }
  };

  const updateLoadingState = (event: HttpProgressEvent) => {
    if (event.total === undefined) {
      return;
    }

    const progress: HttpRequestLoadingProgressState = {
      total: event.total,
      loaded: event.loaded,
      percentage: (event.loaded / event.total) * 100,
      speed: null,
      remainingTime: null,
    };

    const state: HttpRequestLoadingState = {
      executeTime: lastExecuteTime(),
      progress,
    };

    const currentTime = Date.now();
    const elapsedTimeSinceLastEvent = currentTime - lastLoadEventTime();
    const elapsedTimeSinceLastExecute = currentTime - lastExecuteTime();
    const loadedAmount = event.loaded - lastLoadEventAmount();

    // An event in the same millisecond as the last one, or one that carries no new bytes, has no rate
    // to report - dividing by either zero yields Infinity or NaN. Such an event also keeps the
    // baseline where it is, so the next one measures across the wider window instead of restarting.
    const isMeasurable = elapsedTimeSinceLastEvent > 0 && loadedAmount > 0;

    // We only want to calculate speed and remaining time after 2 seconds of the execution
    // This is to avoid showing incorrect speed and remaining time when the request is very fast
    if (isMeasurable && elapsedTimeSinceLastExecute > SPEED_BUFFER_TIME_IN_MS) {
      const bytesPerSecond = (loadedAmount / elapsedTimeSinceLastEvent) * 1000;

      progress.speed = bytesPerSecond;
      progress.remainingTime = Math.round(((event.total - event.loaded) / bytesPerSecond) * 1000);
    }

    if (isMeasurable) {
      lastLoadEventTime.set(currentTime);
      lastLoadEventAmount.set(event.loaded);
    }

    loading.set(state);
  };

  const lastExternalResponseAt = signal<number | null>(null);

  const applyExternalResponse = (externalResponse: { body: ResponseType<TArgs>; expiresAt: number | null }) => {
    response.set(externalResponse.body);
    expiresIn.set(externalResponse.expiresAt);
    error.set(null);
    lastExternalResponseAt.set(Date.now());
  };

  const lastPersistedResponseAt = signal<number | null>(null);

  const applyPersistedResponse = (persistedResponse: { body: ResponseType<TArgs>; expiresAt: number | null }) => {
    response.set(persistedResponse.body);
    expiresIn.set(persistedResponse.expiresAt);
    lastPersistedResponseAt.set(Date.now());
  };

  const httpRequest: HttpRequest<TArgs> = {
    method: options.method,
    url: options.fullPath,
    args: args ?? null,
    execute,
    destroy,
    loading: loading.asReadonly(),
    error: error.asReadonly(),
    response: response.asReadonly(),
    currentEvent: currentEvent.asReadonly(),
    events$: event$.asObservable(),
    isStale,
    expiresAt: expiresIn.asReadonly(),
    subtle: {
      applyExternalResponse,
      lastExternalResponseAt: lastExternalResponseAt.asReadonly(),
      applyPersistedResponse,
      lastPersistedResponseAt: lastPersistedResponseAt.asReadonly(),
      resolveHeaders,
      lastSentHeaders: () => lastSentHeaders,
      attempts: attempts.asReadonly(),
      retryState: retryState.asReadonly(),
      lastDurationMs: lastDurationMs.asReadonly(),
      abort,
      markStale: () => {
        if (!isStale()) expiresIn.set(Date.now());
      },
      setResponse: (body) => response.set(body),
    },
  };

  return httpRequest;
};

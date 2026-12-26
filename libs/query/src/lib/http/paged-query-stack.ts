/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  computed,
  DestroyRef,
  effect,
  inject,
  isDevMode,
  linkedSignal,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { describeQueryDevtoolsFeatures } from '../devtools/query-devtools-features';
import {
  isQueryDevtoolsEnabled,
  registerQueryDevtoolsEntry,
  suppressNextQueryStackDevtools,
} from '../devtools/query-devtools-hook';
import {
  ContentfulGqlLikePaginated,
  DynLikePaginated,
  GgLikePaginated,
  NormalizedPagination,
  Paginated,
} from '@ethlete/types';
import { AnyNewQuery, Query, QueryArgs, RequestArgs, ResponseType } from './query';
import { AnyQueryCreator, QueryArgsOf, QueryCreator } from './query-creator';
import { QueryErrorResponse } from './query-error-response';
import {
  pagedQueryStackNextPageCalledWithoutPreviousPage,
  pagedQueryStackPageBiggerThanTotalPages,
  pagedQueryStackPreviousPageCalledButAlreadyAtFirstPage,
} from './query-errors';
import { isPageOutOfRangeError, QueryFeature } from './query-features';
import { createQueryStack, transformArrayResponse } from './query-stack';

export const ethletePaginationAdapter = <T>(response: Paginated<T>) => {
  const pagination: NormalizedPagination<T> = {
    items: response.items,
    totalPages: response.totalPageCount,
    currentPage: response.currentPage,
    itemsPerPage: response.itemsPerPage,
    totalHits: response.totalHits,
  };

  return pagination;
};

export const ggLikePaginationAdapter = <T>(response: GgLikePaginated<T>) => {
  const pagination: NormalizedPagination<T> = {
    items: response.items,
    totalPages: response.totalPageCount,
    currentPage: response.currentPage,
    itemsPerPage: response.itemsPerPage,
    totalHits: response.totalHits,
  };

  return pagination;
};

export const dynLikePaginationAdapter = <T>(response: DynLikePaginated<T>) => {
  const pagination: NormalizedPagination<T> = {
    items: response.items,
    totalPages: response.totalPages,
    currentPage: response.currentPage,
    itemsPerPage: response.limit,
    totalHits: response.totalHits,
  };

  return pagination;
};

export const contentfulGqlLikePaginationAdapter = <T>(response: ContentfulGqlLikePaginated<T>) => {
  const totalPages = Math.max(Math.ceil(response.total / response.limit), 1); // If there are no items, there is still one page
  const currentPage = Math.max(Math.ceil(response.skip / response.limit) + 1, 1);

  const pagination: NormalizedPagination<T> = {
    items: response.items,
    totalPages,
    currentPage,
    itemsPerPage: response.limit,
    totalHits: response.total,
  };

  return pagination;
};

export const fakePaginationAdapter = (totalHits = 10) => {
  return <T>(response: T) => {
    const pagination: NormalizedPagination<T> = {
      items: [response],
      totalPages: totalHits,
      currentPage: 1,
      itemsPerPage: 1,
      totalHits,
    };

    return pagination;
  };
};

export type CreatePagedQueryStackOptions<
  TArgs extends QueryArgs,
  TNormPagination extends NormalizedPagination<unknown>,
> = {
  /**
   * The normalizer function that will be used to normalize the response to a format that the paged query can understand.
   *
   * There are some built-in normalizers that can be used:
   * - `ethletePaginationAdapter`
   * - `ggLikePaginationAdapter`
   * - `dynLikePaginationAdapter`
   * - `contentfulGqlLikePaginationAdapter`
   * - `fakePaginationAdapter` (for testing purposes)
   *
   * @param currentResponse The current response that was fetched.
   * @param allResponses All responses that were fetched till now including the current response and pagination.
   */
  responseNormalizer: (
    currentResponse: ResponseType<TArgs>,
    allResponses: NonNullable<ResponseType<TArgs>>[],
  ) => TNormPagination;

  /**
   * The query creator function that will be used to create the paged query.
   */
  queryCreator: QueryCreator<TArgs>;

  /**
   * The arguments to create the query.
   * The current page will be passed as an argument.
   * This function can be treated like a computed function. It reacts to signal changes.
   * If a signal changes, the paged query will be reset to the initial page.
   *
   * @example (page) => ({ queryParams: { page, limit:20 } }),
   *
   * @param page The page to fetch next. **Do not modify this argument.**
   * @param allResponses All responses that were fetched till now including pagination.
   */
  args: (page: number, allResponses: NonNullable<ResponseType<TArgs>>[]) => RequestArgs<TArgs> | null;

  /**
   * The features that should be used for all queries in the stack.
   *
   * @throws If the `withArgs` feature is used. This feature is internally used.
   *
   * @example
   * // Due to limitations in TypeScript, you have to manually add the needed generic types if needed.
   * features: [E.withSuccessHandling<GetPostQueryArgs>({ handler: (post) => console.log(post.title) })]
   *
   * @example
   * // If typings are not needed, you can use the feature without generics.
   * features: [E.withPolling({ interval: 5000 })]
   */
  features?: QueryFeature<any>[];

  /**
   * The page to start this paged query from.
   * @default 1
   */
  initialPage?: number;

  /**
   * If true, no queries will be executed while the paged query is loading.
   * This is useful if you need the current response to be used in the next query.
   *
   * This governs the `fetchNextPage()` / `fetchPreviousPage()` methods only. The
   * `canFetchNextPage` / `canFetchPreviousPage` signals are `false` while any page loads either way,
   * so a UI bound to them never issues the concurrent call this option would allow.
   */
  blockExecutionDuringLoading?: boolean;
};

export type PagedQueryStackResetOptions = {
  /**
   * The page to reset this paged query to.
   * This will clear everything and start from this page.
   * It holds for this reset only: a later args change or a plain `reset()` starts at the default again.
   * @default 1 // or the value passed in the `initialPage` option when creating the paged query.
   */
  initialPage?: number;
};

export type PagedQueryStackExecuteOptions<TNormPagination extends NormalizedPagination<unknown>> = {
  /**
   * If provided, only the queries that match the condition will be executed.
   * This will also execute the previous and next query to the one that matched the condition.
   * If not provided, all queries will be executed.
   *
   * @example
   * myPagedQuery.execute({ where: (item) => item.id === 4 });
   */
  where?: (item: TNormPagination['items'][number], index: number, array: TNormPagination['items']) => boolean;

  /**
   * If true, the cache will be used (if not expired) and the request will not be made.
   * @default false
   */
  allowCache?: boolean;
};

export type PagedQueryStackDirection = 'next' | 'previous';

export type AnyPagedQueryStack = PagedQueryStack<AnyNewQuery, NormalizedPagination<unknown>>;

export type PagedQueryStack<TQuery extends AnyNewQuery, TNormPagination extends NormalizedPagination<unknown>> = {
  /**
   * The pagination of the last executed query in the paged query.
   */
  maxPagination: Signal<TNormPagination | null>;

  /**
   * The pagination of the first executed query in the paged query.
   */
  minPagination: Signal<TNormPagination | null>;

  /**
   * Whether the last page of the paged query is loaded or not.
   * Also true once the server reports the page after the loaded ones as out of range.
   */
  isLastPageLoaded: Signal<boolean>;

  /**
   * Whether the first page of the paged query is loaded or not.
   */
  isFirstPageLoaded: Signal<boolean>;

  /**
   * Fetches the previous page of the paged query, or retries it if its last fetch failed.
   *
   * @throws If the paged query is already at the first page.
   */
  fetchPreviousPage: () => TQuery | null;

  /**
   * Fetches the next page of the paged query, or retries it if its last fetch failed.
   *
   * @throws If the paged query is already at the last page.
   */
  fetchNextPage: () => TQuery | null;

  /**
   * Whether the previous page can be fetched or not.
   *
   * This will be false if the paged query is already at the first page or if the paged query is loading.
   */
  canFetchPreviousPage: Signal<boolean>;

  /**
   * Whether the next page can be fetched or not.
   *
   * This will be false if the paged query is already at the last page or if the paged query is loading.
   */
  canFetchNextPage: Signal<boolean>;

  /**
   * The items of the paged query. A page at the end that the server reports as out of range on a refresh is left out.
   */
  items: Signal<TNormPagination['items']>;

  /**
   * Whether the paged query is loading or not.
   */
  loading: Signal<boolean>;

  /**
   * The error that occurred during the last execution of the paged query.
   * A page at the end that no longer exists on the server is not an error while an earlier page is loaded.
   */
  error: Signal<QueryErrorResponse | null>;

  /**
   * The last query executed in the paged query.
   */
  lastQuery: Signal<Query<QueryArgsOf<TQuery>> | null>;

  /**
   * Whether the paged query is loading its first page and has no response to show yet.
   */
  isFirstLoad: Signal<boolean>;

  /**
   * The queries in the paged query stack.
   */
  queries: Signal<TQuery[]>;

  /**
   * Resets the paged query to the `initialPage` it was created with, or to the one passed here.
   */
  reset: (resetOptions?: PagedQueryStackResetOptions) => void;

  /**
   * Executes the paged query.
   */
  execute: (options?: PagedQueryStackExecuteOptions<TNormPagination>) => void;

  /**
   * Fetches every page again whose last fetch failed. Does nothing while `error` is `null`.
   * Use it for a retry button, since `canFetchNextPage` and `canFetchPreviousPage` stay false after a page failed.
   */
  retryFailed: () => void;

  /**
   * The current direction of the paged query.
   */
  direction: Signal<PagedQueryStackDirection>;
};

export const createPagedQueryStack = <
  TCreator extends AnyQueryCreator,
  TArgs extends QueryArgsOf<TCreator>,
  TNormPagination extends NormalizedPagination<unknown>,
>(
  options: CreatePagedQueryStackOptions<TArgs, TNormPagination>,
) => {
  const { responseNormalizer, queryCreator, features } = options;

  const currentPageArgs = signal<RequestArgs<TArgs> | null>(null);
  const defaultInitialPage = options.initialPage ?? 1;
  const loadedMinPage = signal(defaultInitialPage);
  const loadedMaxPage = signal(defaultInitialPage);
  let requestedInitialPage: number | null = null;
  const resetTrigger = signal(0);

  const pageDirection = signal<PagedQueryStackDirection>('next');

  suppressNextQueryStackDevtools();
  const stack = createQueryStack({
    args: () => null,
    queryCreator,
    append: true,
    features,
    appendFn: (oldQueries, newQueries) => {
      const newQuery = newQueries[0];
      const dir = pageDirection();

      if (!newQuery) {
        const lastQuery = oldQueries[oldQueries.length - 1] ?? null;

        return { queries: oldQueries, lastQuery };
      } else if (dir === 'previous') {
        const queries = [newQuery, ...oldQueries];

        return { queries, lastQuery: queries[queries.length - 1] ?? null };
      } else {
        return { queries: [...oldQueries, newQuery], lastQuery: newQuery };
      }
    },
    transform: transformArrayResponse,
  });

  effect(() => {
    resetTrigger();

    const initialPage = requestedInitialPage ?? defaultInitialPage;
    const args = options.args(initialPage, []);

    if (args !== null) requestedInitialPage = null;

    untracked(() => {
      stack.clear();
      pageDirection.set('next');
      currentPageArgs.set(args);
      loadedMinPage.set(initialPage);
      loadedMaxPage.set(initialPage);
      stack.subtle.runWithArgs(args);
    });
  });

  const vanishedPageCount = linkedSignal<
    { query: Query<TArgs>; loading: boolean; error: QueryErrorResponse | null }[],
    number
  >({
    source: () => stack.queries().map((query) => ({ query, loading: query.loading() !== null, error: query.error() })),
    computation: (pages, previous) => {
      const vanishedBefore = previous?.value ? previous.source.slice(-previous.value).map(({ query }) => query) : [];

      // A request clears the error when it starts, so a refresh would show the vanished page again until it settles.
      const isVanished = ({ query, loading, error }: (typeof pages)[number]) =>
        loading ? vanishedBefore.includes(query) : error !== null && isPageOutOfRangeError(error);

      const fromEnd = [...pages].reverse();

      return Math.max(
        fromEnd.findIndex((page) => !isVanished(page)),
        0,
      );
    },
  });

  const existingPages = computed(() => stack.queries().slice(0, stack.queries().length - vanishedPageCount()));
  const responses = computed(() => transformArrayResponse(existingPages().map((query) => query.response())));

  const error = computed(
    () =>
      existingPages()
        .map((query) => query.error())
        .find((e) => e !== null) ?? null,
  );

  const maxPagination = computed(() => {
    const res = existingPages().at(-1)?.response();
    const all = responses();

    if (!res) return null;

    return responseNormalizer(res, all);
  });

  const minPagination = computed(() => {
    const res = stack.firstQuery()?.response();
    const all = responses();

    if (!res) return null;

    return responseNormalizer(res, all);
  });

  const isFirstPageLoaded = computed(() => {
    const min = minPagination();

    return min ? loadedMinPage() === 1 : false;
  });

  const isLastPageLoaded = computed(() => {
    const max = maxPagination();

    return max ? vanishedPageCount() > 0 || loadedMaxPage() >= max.totalPages : false;
  });

  const isFailedPage = (query: Query<TArgs>) => query.error() !== null && query.response() === null && !query.loading();

  const retryFailedPagesAtEnd = (direction: PagedQueryStackDirection) => {
    const queries = stack.queries();
    const vanished = queries.slice(existingPages().length);
    const fromEnd = direction === 'next' ? [...queries].reverse() : queries;
    const firstLoaded = fromEnd.findIndex((query) => !isFailedPage(query) && !vanished.includes(query));
    const failed = firstLoaded === -1 ? fromEnd : fromEnd.slice(0, firstLoaded);

    if (!failed.length) return null;

    pageDirection.set(direction);

    for (const query of failed) query.execute();

    return failed[0] ?? null;
  };

  const retryFailed = () => {
    const queries = stack.queries();
    const failed = existingPages().filter((query) => query.error() !== null && !query.loading());
    const [first, last] = [queries[0], queries.at(-1)];
    const isFirstFailed = !!first && isFailedPage(first);
    const isLastFailed = !!last && isFailedPage(last);

    if (isFirstFailed !== isLastFailed) pageDirection.set(isFirstFailed ? 'previous' : 'next');

    for (const query of failed) query.execute();
  };

  const fetchPreviousPage = () => {
    const page = loadedMinPage() - 1;
    const allResponses = responses();

    if (!canFetchNewPage(page)) {
      return null;
    }

    const retried = retryFailedPagesAtEnd('previous');

    if (retried) return retried;

    if (page < 1) {
      if (isDevMode()) {
        throw pagedQueryStackPreviousPageCalledButAlreadyAtFirstPage();
      }

      return null;
    }

    const args = options.args(page, allResponses);
    pageDirection.set('previous');

    const firstQueryBefore = stack.firstQuery();
    stack.subtle.runWithArgs(args);

    // `runWithArgs` returns the stack's last query, which stays the highest page here: the query
    // created for a backward fetch is prepended, so it is the stack's first query.
    const firstQueryAfter = stack.firstQuery();
    const query = firstQueryAfter === firstQueryBefore ? null : firstQueryAfter;

    if (query) {
      currentPageArgs.set(args);
      loadedMinPage.set(page);
    }

    return query;
  };

  const latestSettledPagination = () => {
    const all = responses();
    const queries = existingPages();

    for (let i = queries.length - 1; i >= 0; i--) {
      const res = queries[i]?.response();

      if (res) return responseNormalizer(res, all);
    }

    return null;
  };

  const fetchNextPage = () => {
    const page = loadedMaxPage() + 1;
    const currentPagination = latestSettledPagination();
    const allResponses = responses();

    if (!canFetchNewPage(page - vanishedPageCount())) {
      return null;
    }

    if (!currentPagination) {
      if (isDevMode()) {
        throw pagedQueryStackNextPageCalledWithoutPreviousPage();
      }

      return null;
    }

    const retried = retryFailedPagesAtEnd('next');

    if (retried) return retried;

    if (page > currentPagination.totalPages) {
      if (isDevMode()) {
        throw pagedQueryStackPageBiggerThanTotalPages(page, currentPagination.totalPages);
      }

      return null;
    }

    const args = options.args(page, allResponses);
    pageDirection.set('next');

    const lastQueryBefore = stack.lastQuery();
    const lastQueryAfter = stack.subtle.runWithArgs(args);
    const query = lastQueryAfter === lastQueryBefore ? null : lastQueryAfter;

    if (query) {
      currentPageArgs.set(args);
      loadedMaxPage.set(page);
    }

    return query;
  };

  const canFetchNewPage = (pageToLoad: number) => {
    const currentMaxPagination = maxPagination();
    const currentMinPagination = minPagination();

    if (options.blockExecutionDuringLoading && stack.anyLoading()) {
      return false;
    }

    if (!currentMaxPagination || !currentMinPagination) {
      return true;
    }

    const isOneMinusMinPagination = pageToLoad === currentMinPagination.currentPage - 1;
    const isOnePlusMaxPagination = pageToLoad === currentMaxPagination.currentPage + 1;

    if (!options.blockExecutionDuringLoading) {
      return true;
    }

    return isOneMinusMinPagination || isOnePlusMaxPagination;
  };

  const reset = (resetOptions?: PagedQueryStackResetOptions) => {
    requestedInitialPage = resetOptions?.initialPage ?? null;
    pageDirection.set('next');
    resetTrigger.update((v) => v + 1);
  };

  const canFetchPreviousPage = computed(() => {
    const currentMinPagination = minPagination();

    if (!currentMinPagination || stack.anyLoading()) return false;

    return loadedMinPage() > 1;
  });
  const canFetchNextPage = computed(() => {
    const currentMaxPagination = maxPagination();

    if (!currentMaxPagination || vanishedPageCount() > 0 || stack.anyLoading()) return false;

    return loadedMaxPage() < currentMaxPagination.totalPages;
  });

  const items = computed(() => {
    const res = responses();
    return res.map((r) => responseNormalizer(r, res).items).flat();
  });

  const isFirstLoad = computed(() => {
    const query = stack.lastQuery();

    return stack.queries().length === 1 && !!query?.loading() && query.response() === null;
  });

  const execute = (options?: PagedQueryStackExecuteOptions<TNormPagination>) =>
    untracked(() => {
      const whereFn = options?.where;

      if (whereFn) {
        const queriesToExecute = new Set<Query<TArgs>>();
        const all = responses();

        for (const [index, query] of stack.queries().entries()) {
          const res = query.response();
          const err = query.error();

          if (err) {
            queriesToExecute.add(query);
          } else if (res) {
            if (responseNormalizer(res, all).items.some((item, i, a) => whereFn(item, i, a))) {
              queriesToExecute.add(query);

              // Also execute the previous and next query to the one that matched the condition.

              if (index !== 0) {
                const prevQuery = stack.queries()[index - 1];

                if (prevQuery) {
                  queriesToExecute.add(prevQuery);
                }
              }

              if (index !== stack.queries().length - 1) {
                const nextQuery = stack.queries()[index + 1];

                if (nextQuery) {
                  queriesToExecute.add(nextQuery);
                }
              }
            }
          }
        }

        for (const query of queriesToExecute) {
          query.execute({ options: { allowCache: options.allowCache } });
        }
      } else {
        stack.execute({ allowCache: options?.allowCache });
      }
    });

  const pagedQuery: PagedQueryStack<Query<TArgs>, TNormPagination> = {
    maxPagination,
    minPagination,
    fetchPreviousPage: () => untracked(fetchPreviousPage),
    fetchNextPage: () => untracked(fetchNextPage),
    canFetchPreviousPage,
    canFetchNextPage,
    items,
    direction: pageDirection.asReadonly(),
    loading: stack.anyLoading,
    error,
    lastQuery: stack.lastQuery,
    isFirstLoad,
    queries: stack.queries,
    isLastPageLoaded,
    isFirstPageLoaded,
    reset,
    execute,
    retryFailed: () => untracked(retryFailed),
  };

  if (isQueryDevtoolsEnabled()) {
    const unregister = registerQueryDevtoolsEntry({
      kind: 'paged-query-stack',
      handle: pagedQuery,
      meta: {
        features: describeQueryDevtoolsFeatures(features),
      },
    });

    inject(DestroyRef).onDestroy(unregister);
  }

  return pagedQuery;
};

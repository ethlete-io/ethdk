import { Signal } from '@angular/core';

const refreshRetries = /* @__PURE__ */ new WeakMap<object, Signal<boolean>>();

export const registerRefreshRetrying = (provider: object, isRefreshRetrying: Signal<boolean>) => {
  refreshRetries.set(provider, isRefreshRetrying);
};

/** Whether the provider's current token refresh failed at least once and is still being retried. */
export const isRefreshRetrying = (provider: object) => refreshRetries.get(provider)?.() ?? false;

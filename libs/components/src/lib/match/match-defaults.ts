import { defineStaticRootProvider, toInjectFn, toProvideFn } from '@ethlete/core';
import { MatchEmblemFit, MatchFlagPlacement } from './match-participant.types';

/** What stands in for a participant's emblem when it has none or the image fails: the initial in a circle, or a crest outline. */
export type MatchEmblemFallback = 'initial' | 'shield';

export type MatchDefaults = {
  emblemFallback: MatchEmblemFallback;
  /** How an emblem fills its frame. */
  emblemFit: MatchEmblemFit;
  /** Where a participant's country flag goes. */
  flagPlacement: MatchFlagPlacement;
};

export const DEFAULT_MATCH_DEFAULTS: MatchDefaults = {
  emblemFallback: 'initial',
  emblemFit: 'contain',
  flagPlacement: 'line',
};

const MATCH_DEFAULTS_DEF = /* @__PURE__ */ defineStaticRootProvider(DEFAULT_MATCH_DEFAULTS, {
  name: 'MatchDefaults',
});

/**
 * Set how every participant below this injector is drawn: in match cards, bracket cards, standings and on its own.
 * Partial - whatever you leave out keeps its {@link DEFAULT_MATCH_DEFAULTS} value. An input set on a component still
 * wins.
 *
 * @example
 * provideMatchDefaults({ emblemFit: 'natural', flagPlacement: 'emblem' });
 */
export const provideMatchDefaults = /* @__PURE__ */ toProvideFn(MATCH_DEFAULTS_DEF);
export const injectMatchDefaults = /* @__PURE__ */ toInjectFn(MATCH_DEFAULTS_DEF);

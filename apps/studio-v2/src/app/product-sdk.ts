// vite.config.mts resolves this file's imports from the product's own SDK: cells need its theme tokens and dialect.
export { ɵProvideColorThemes, ɵProvideSurfaceThemes } from '@ethlete/core';
export { themeCss } from '@ethlete/core/design/theme-css';
// A product SDK older than an export must still load the shell: take newer exports through the namespace.
export * as productComponents from '@ethlete/components';
export const productSdkProblem: string | null = null;

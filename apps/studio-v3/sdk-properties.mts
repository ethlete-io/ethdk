import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AtRule, parse, type Root } from 'postcss';

const propertiesIn = (root: Root) => {
  const found: AtRule[] = [];
  root.walkAtRules('property', (rule) => {
    found.push(rule);
  });

  return found;
};

/**
 * Moves the `@property` rules of the SDK's stylesheets to where a stylesheet says `@sdk-properties;`: Chromium restyles
 * the whole document for each stylesheet that brings one, so none may come with a component.
 */
export const sdkProperties = (libs: string) => {
  let known: Map<string, AtRule> | null = null;
  const readKnown = () =>
    new Map(
      globSync('*/src/**/*.css', { cwd: libs })
        .sort()
        .map((file) => readFileSync(join(libs, file), 'utf8'))
        .filter((css) => css.includes('@property'))
        .flatMap((css) => propertiesIn(parse(css)))
        .map((rule) => [rule.params, rule] as const),
    );

  return {
    postcssPlugin: 'studio-sdk-properties',
    Once(root: Root) {
      if (root.source?.input.file?.startsWith(libs)) {
        for (const rule of propertiesIn(root)) if ((known ??= readKnown()).has(rule.params)) rule.remove();

        return;
      }
      root.walkAtRules('sdk-properties', (rule) => {
        rule.replaceWith([...(known ??= readKnown()).values()].map((one) => one.clone()));
      });
    },
  };
};

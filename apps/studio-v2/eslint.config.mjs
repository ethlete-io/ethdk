import ethlete from '@ethlete/eslint-plugin';
import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  { ignores: ['e2e/fixture-*/.ethlete/**'] },
  {
    ...ethlete.configs.recommendedTs,
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.test.ts'],
    rules: {
      ...ethlete.configs.recommendedTs.rules,
      ...ethlete.configs.recommendedAngularTs.rules,
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'et',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: ['element', 'attribute'],
          prefix: 'et',
          style: 'kebab-case',
        },
      ],
      '@angular-eslint/no-output-on-prefix': 'error',
    },
  },
  {
    files: ['**/direction.component.ts'],
    rules: { 'ethlete/require-view-encapsulation-none': 'off' },
  },
  {
    files: ['server', 'src', 'agent', 'electron'].map((dir) => `${dir}/**/*.{ts,mts,mjs}`),
    ignores: ['**/*.test.*', '**/*.spec.*', '**/__fixtures__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...['Literal', 'TemplateElement'].map((type) => ({
          selector: `${type}[value=/tomflix|farn|fifagg/i]`,
          message: 'Studio v2 tool code must not name a product; read it from the project.',
        })),
      ],
    },
  },
  ethlete.configs.recommendedTemplate,
  ethlete.configs.recommendedSpec,
];

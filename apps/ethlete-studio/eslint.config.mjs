import ethlete from '@ethlete/eslint-plugin';
import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';
import { CANVAS_CAMERA_KNOWN } from './eslint-rules/canvas-camera-known.mjs';
import { SWALLOWED_WAIT_MESSAGE, SWALLOWED_WAIT_SELECTOR } from './e2e/no-swallowed-wait.mjs';
import { canvasCameraOwn } from './eslint-rules/canvas-camera-own.mjs';
import { overlayOpensPart } from './eslint-rules/overlay-opens-part.mjs';

export default [
  { ignores: ['src-tauri/target', 'src/styles/*.d.ts'] },
  ...baseConfig,
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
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
          prefix: 'ethlete',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: ['element', 'attribute'],
          prefix: 'ethlete',
          style: 'kebab-case',
        },
      ],
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      '@angular-eslint/no-output-on-prefix': 'error',
      'ethlete/no-silent-catch-error': ['error', { tryCatch: true }],
    },
  },
  {
    files: [
      'src/app/components/design-canvas/canvas-viewport.ts',
      'src/app/components/design-canvas/frame-zoom-viewport.ts',
      'src/app/components/design-canvas/pointer-focus.ts',
      'src/app/design-parts/sketch-head/toolbar-system.ts',
    ],
    rules: {
      'ethlete/no-dom-query': 'off',
      'ethlete/no-direct-dom-manipulation': 'off',
      'ethlete/prefer-rxjs-timer': 'off',
      'ethlete/no-native-observers': 'off',
      'no-restricted-globals': 'off',
    },
  },
  {
    files: ['src/app/**/*.ts'],
    plugins: { studio: { rules: { 'canvas-camera-own': canvasCameraOwn, 'overlay-opens-part': overlayOpensPart } } },
    rules: { 'studio/overlay-opens-part': 'error' },
  },
  {
    files: ['src/app/design-parts/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: { 'studio/canvas-camera-own': ['error', { known: CANVAS_CAMERA_KNOWN }] },
  },
  {
    files: ['e2e/**/*.mjs'],
    ignores: ['**/*.spec.mjs'],
    rules: {
      'no-restricted-syntax': ['error', { selector: SWALLOWED_WAIT_SELECTOR, message: SWALLOWED_WAIT_MESSAGE }],
    },
  },
  ethlete.configs.recommendedTemplate,
  {
    files: ['src/app/**/*.html'],
    ignores: ['**/*.spec.ts/**'],
    rules: { 'ethlete/no-literal-template-text': 'error', 'ethlete/no-hand-built-control': 'error' },
  },
  {
    files: [
      'src/app/design-parts/comment-flow/comment-row.component.html',
      'src/app/design-parts/disclosure/disclosure.component.html',
      'src/app/design-parts/shell-main/shell-main.component.html',
      'src/app/design-parts/system-page/open-points-popover.component.ts/**',
    ],
    rules: { 'ethlete/no-hand-built-control': 'off' },
  },
  ethlete.configs.recommendedSpec,
];

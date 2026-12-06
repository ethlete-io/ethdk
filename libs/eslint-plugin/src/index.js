// @ts-check
'use strict';

const noInjectChain = require('./rules/no-inject-chain');
const noTrivialReturnType = require('./rules/no-trivial-return-type');
const noSubscribeInPipe = require('./rules/no-subscribe-in-pipe');
const noRxjsInEffect = require('./rules/no-rxjs-in-effect');
const noEffectCleanupReturn = require('./rules/no-effect-cleanup-return');
const preferComputedLinkedSignalSource = require('./rules/prefer-computed-linked-signal-source');
const noReadonlySignal = require('./rules/no-readonly-signal');
const noScreamingCaseLocal = require('./rules/no-screaming-case-local');
const preferRxjsTimer = require('./rules/prefer-rxjs-timer');
const preferLinkedSignal = require('./rules/prefer-linked-signal');
const noTrivialWrapperMethod = require('./rules/no-trivial-wrapper-method');
const noDirectDomManipulation = require('./rules/no-direct-dom-manipulation');
const noNativeObservers = require('./rules/no-native-observers');
const preferViewportSize = require('./rules/prefer-viewport-size');
const preferMatchMedia = require('./rules/prefer-match-media');
const preferElementDimensions = require('./rules/prefer-element-dimensions');
const preferScrollState = require('./rules/prefer-scroll-state');
const noTypeOnlyImport = require('./rules/no-type-only-import');
const guardReturnNewline = require('./rules/guard-return-newline');
const noSubscribeWithBody = require('./rules/no-subscribe-with-body');
const requireDollarSuffix = require('./rules/require-dollar-suffix');
const noPipeLogic = require('./rules/no-pipe-logic');
const enforceRoutingViewNaming = require('./rules/enforce-routing-view-naming');
const noRedundantOnPushChangeDetection = require('./rules/no-redundant-on-push-change-detection');
const requireOnPushChangeDetection = require('./rules/require-on-push-change-detection');
const requireViewEncapsulationNone = require('./rules/require-view-encapsulation-none');
const noLegacyAngularDecorators = require('./rules/no-legacy-angular-decorators');
const noAngularSeoServices = require('./rules/no-angular-seo-services');
const preferCloneEqual = require('./rules/prefer-clone-equal');
const noDocumentCookie = require('./rules/no-document-cookie');
const noCspUnsafe = require('./rules/no-csp-unsafe');
const injectMemberAccessibility = require('./rules/inject-member-accessibility');
const noRedundantInternal = require('./rules/no-redundant-internal');
const templateMemberAccessibility = require('./rules/template-member-accessibility');
const noAngularRouterApi = require('./rules/no-angular-router-api');
const noWindowLocation = require('./rules/no-window-location');
const noLocaleId = require('./rules/no-locale-id');
const noMemberAlias = require('./rules/no-member-alias');
const noUnusedClassMember = require('./rules/no-unused-class-member');
const noDomQuery = require('./rules/no-dom-query');
const noLeadingUnderscoreClassMember = require('./rules/no-leading-underscore-class-member');
const noEmptyAngularMetadataArrays = require('./rules/no-empty-angular-metadata-arrays');
const noTemplateLiteralBeforeInlineTemplate = require('./rules/no-template-literal-before-inline-template');
const noStandaloneFlag = require('./rules/no-standalone-flag');
const noEmptyNewlinesBetweenImports = require('./rules/no-empty-newlines-between-imports');
const angularDecoratorPropertyOrder = require('./rules/angular-decorator-property-order');
const classMemberOrder = require('./rules/class-member-order');
const classConstantProperty = require('./rules/class-constant-property');
const preferConciseAngularHostDirectives = require('./rules/prefer-concise-angular-host-directives');
const preferConciseAngularStyleMetadata = require('./rules/prefer-concise-angular-style-metadata');
const noTypedInjectedElementRef = require('./rules/no-typed-injected-element-ref');
const noNativeHtmlInputName = require('./rules/no-native-html-input-name');
const preferPresentTenseOutput = require('./rules/prefer-present-tense-output');
const preferStaticBooleanProperties = require('./rules/prefer-static-boolean-properties');
const noImpureTopLevelProvider = require('./rules/no-impure-top-level-provider');
const noLegacyPrepareWithoutInjector = require('./rules/no-legacy-prepare-without-injector');
const requireFormSubmit = require('./rules/require-form-submit');
const noNativeTitle = require('./rules/no-native-title');
const noLiteralTemplateText = require('./rules/no-literal-template-text');
const noCdkImport = require('./rules/no-cdk-import');
const noLegacyQueryImport = require('./rules/no-legacy-query-import');
const noAsyncAwait = require('./rules/no-async-await');
const noSilentCatchError = require('./rules/no-silent-catch-error');
const noEnum = require('./rules/no-enum');
const consistentTypeDefinitions = require('./rules/consistent-type-definitions');
const noOldThemeToken = require('./rules/no-old-theme-token');
const noHandMixedState = require('./rules/no-hand-mixed-state');
const noHandBuiltControl = require('./rules/no-hand-built-control');
const { cssTextLanguage } = require('./languages/css-text');
const takeUntilDestroyedLast = require('./rules/take-until-destroyed-last');
const { recommendedTs, recommendedAngularTs, recommendedTemplate, recommendedSpec } = require('./configs/recommended');
const { version } = require('../package.json');

/** @type {import('eslint').ESLint.Plugin} */
const plugin = {
  meta: {
    name: '@ethlete/eslint-plugin',
    version,
  },
  rules: {
    'no-inject-chain': noInjectChain,
    'no-legacy-prepare-without-injector': noLegacyPrepareWithoutInjector,
    'no-trivial-return-type': noTrivialReturnType,
    'no-subscribe-in-pipe': noSubscribeInPipe,
    'take-until-destroyed-last': takeUntilDestroyedLast,
    'no-rxjs-in-effect': noRxjsInEffect,
    'no-effect-cleanup-return': noEffectCleanupReturn,
    'no-readonly-signal': noReadonlySignal,
    'no-screaming-case-local': noScreamingCaseLocal,
    'prefer-rxjs-timer': preferRxjsTimer,
    'prefer-linked-signal': preferLinkedSignal,
    'prefer-computed-linked-signal-source': preferComputedLinkedSignalSource,
    'no-trivial-wrapper-method': noTrivialWrapperMethod,
    'no-direct-dom-manipulation': noDirectDomManipulation,
    'no-native-observers': noNativeObservers,
    'prefer-viewport-size': preferViewportSize,
    'prefer-match-media': preferMatchMedia,
    'prefer-element-dimensions': preferElementDimensions,
    'prefer-scroll-state': preferScrollState,
    'no-type-only-import': noTypeOnlyImport,
    'guard-return-newline': guardReturnNewline,
    'no-subscribe-with-body': noSubscribeWithBody,
    'require-dollar-suffix': requireDollarSuffix,
    'no-pipe-logic': noPipeLogic,
    'enforce-routing-view-naming': enforceRoutingViewNaming,
    'no-redundant-on-push-change-detection': noRedundantOnPushChangeDetection,
    'require-on-push-change-detection': requireOnPushChangeDetection,
    'require-view-encapsulation-none': requireViewEncapsulationNone,
    'no-legacy-angular-decorators': noLegacyAngularDecorators,
    'no-angular-seo-services': noAngularSeoServices,
    'prefer-clone-equal': preferCloneEqual,
    'no-document-cookie': noDocumentCookie,
    'no-csp-unsafe': noCspUnsafe,
    'inject-member-accessibility': injectMemberAccessibility,
    'no-redundant-internal': noRedundantInternal,
    'template-member-accessibility': templateMemberAccessibility,
    'no-angular-router-api': noAngularRouterApi,
    'no-window-location': noWindowLocation,
    'no-locale-id': noLocaleId,
    'no-member-alias': noMemberAlias,
    'no-unused-class-member': noUnusedClassMember,
    'no-dom-query': noDomQuery,
    'no-leading-underscore-class-member': noLeadingUnderscoreClassMember,
    'no-empty-angular-metadata-arrays': noEmptyAngularMetadataArrays,
    'no-template-literal-before-inline-template': noTemplateLiteralBeforeInlineTemplate,
    'no-standalone-flag': noStandaloneFlag,
    'no-empty-newlines-between-imports': noEmptyNewlinesBetweenImports,
    'angular-decorator-property-order': angularDecoratorPropertyOrder,
    'class-member-order': classMemberOrder,
    'class-constant-property': classConstantProperty,
    'prefer-concise-angular-host-directives': preferConciseAngularHostDirectives,
    'prefer-concise-angular-style-metadata': preferConciseAngularStyleMetadata,
    'no-typed-injected-element-ref': noTypedInjectedElementRef,
    'no-native-html-input-name': noNativeHtmlInputName,
    'prefer-present-tense-output': preferPresentTenseOutput,
    'prefer-static-boolean-properties': preferStaticBooleanProperties,
    'no-impure-top-level-provider': noImpureTopLevelProvider,
    'require-form-submit': requireFormSubmit,
    'no-native-title': noNativeTitle,
    'no-literal-template-text': noLiteralTemplateText,
    'no-cdk-import': noCdkImport,
    'no-legacy-query-import': noLegacyQueryImport,
    'no-async-await': noAsyncAwait,
    'no-silent-catch-error': noSilentCatchError,
    'no-enum': noEnum,
    'consistent-type-definitions': consistentTypeDefinitions,
    'no-old-theme-token': noOldThemeToken,
    'no-hand-mixed-state': noHandMixedState,
    'no-hand-built-control': noHandBuiltControl,
  },
  languages: {
    css: cssTextLanguage,
  },
};

// Inject the plugin reference into the configs so consumers don't have to
/** @type {import('eslint').Linter.Config} */
const recommendedTsWithPlugin = {
  ...recommendedTs,
  plugins: { ethlete: plugin },
};

/** @type {import('eslint').Linter.Config} */
const recommendedTemplateWithPlugin = {
  ...recommendedTemplate,
  plugins: { ethlete: plugin },
};

const configs = {
  /** TypeScript rules (merged into a files: ['**\/*.ts'] block) */
  recommendedTs: recommendedTsWithPlugin,
  /** `@angular-eslint/*` rules for TypeScript files (files: ['**\/*.ts']) */
  recommendedAngularTs,
  /** Angular template rules (merged into a files: ['**\/*.html'] block) */
  recommendedTemplate: recommendedTemplateWithPlugin,
  /** Relaxed rules for spec files (files: ['**\/*.spec.ts']) */
  recommendedSpec,
  /**
   * Both together as a flat array — the most common usage:
   *   export default [...baseConfig, ...ethlete.configs.recommended]
   */
  recommended: [recommendedTsWithPlugin, recommendedAngularTs, recommendedTemplateWithPlugin, recommendedSpec],
};

const ethletePlugin = { ...plugin, configs };

module.exports = ethletePlugin;

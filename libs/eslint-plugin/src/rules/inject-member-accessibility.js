// @ts-check
'use strict';

const { getMemberName, isReferencedFromTemplateOrHost } = require('./internals/angular-member-visibility');
const { isImportedAs } = require('./internals/import-resolution');
const { buildAccessibilityFix } = require('./internals/member-accessibility-fix');

/**
 * @param {import('eslint').SourceCode} sourceCode
 * @param {any} node
 */
const isInjectCall = (sourceCode, node) => {
  if (!node || node.type !== 'PropertyDefinition' || !node.value) return false;
  if (node.value.type !== 'CallExpression') return false;
  return isImportedAs(sourceCode, node.value.callee, 'inject');
};

/** @type {import('eslint').Rule.RuleModule} */
const injectMemberAccessibility = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require injected class members to be private by default, protected when referenced from an Angular template or host binding, and allow explicit public when intentionally exposing an external API.',
      recommended: true,
    },
    fixable: 'code',
    hasSuggestions: true,
    schema: [],
    messages: {
      shouldBePrivate:
        'Injected member `{{name}}` should be private. Use protected only when it is referenced from a template or host binding.',
      shouldBeProtected:
        'Injected member `{{name}}` should be protected because it is referenced from a template or host binding. Use public only when it intentionally exposes an external API across class boundaries.',
      addModifier: 'Add the `{{accessibility}}` modifier to `{{name}}`.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;

    /**
     * A member without a modifier may be read from another file, which an auto-fix would break.
     * @param {any} node
     * @param {string} name
     * @param {'private' | 'protected'} accessibility
     */
    const report = (node, name, accessibility) => {
      const messageId = accessibility === 'private' ? 'shouldBePrivate' : 'shouldBeProtected';
      const fix = buildAccessibilityFix(node, sourceCode, accessibility);

      if (node.accessibility) {
        context.report({ node, messageId, data: { name }, fix });
        return;
      }

      context.report({
        node,
        messageId,
        data: { name },
        suggest: fix ? [{ messageId: 'addModifier', data: { name, accessibility }, fix }] : [],
      });
    };

    return {
      PropertyDefinition(node) {
        if (!isInjectCall(context.sourceCode, node)) return;

        const classNode = node.parent && node.parent.type === 'ClassBody' ? node.parent.parent : null;
        if (!classNode || (classNode.type !== 'ClassDeclaration' && classNode.type !== 'ClassExpression')) return;

        const memberName = getMemberName(node);
        if (!memberName) return;

        const isTemplateOrHostVisible = isReferencedFromTemplateOrHost(classNode, memberName, context);
        const isAbstractClass = classNode.abstract === true;

        if (isTemplateOrHostVisible) {
          if (node.accessibility === 'protected' || node.accessibility === 'public') return;

          report(node, memberName, 'protected');

          return;
        }

        if (node.accessibility === 'private' || node.accessibility === 'public') return;

        if (isAbstractClass) {
          if (node.accessibility === 'protected') return;

          report(node, memberName, 'protected');

          return;
        }

        report(node, memberName, 'private');
      },
    };
  },
};

module.exports = injectMemberAccessibility;

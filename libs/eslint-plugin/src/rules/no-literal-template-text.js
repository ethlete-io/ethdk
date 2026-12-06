// @ts-check
'use strict';

/**
 * Flags fixed visible text in an Angular template - text nodes, the static parts of an interpolation, and static
 * attributes a user sees or hears (`aria-label`, `placeholder`, `alt`, `title`, `aria-description`). Visible text
 * comes from a label constant or a translation instead.
 *
 *   <button>Save</button>                   ✘
 *   <span>{{ count() }} items</span>        ✘
 *   <input placeholder="Search" />          ✘
 *   <button>{{ LABELS.save }}</button>      ✔
 *   <span>{{ count() }} · {{ total() }}</span> ✔ (no letters)
 *
 * Options: `allow` lists exact texts that may stay (a brand name), `ignoreElements` the elements whose content is
 * not checked (default `code`, `pre`, `kbd`, `samp`, `script`, `style`).
 */

const LETTER = /\p{L}/u;
const VISIBLE_ATTRIBUTES = new Set(['aria-label', 'aria-description', 'placeholder', 'alt', 'title']);
const IGNORED_ELEMENTS = ['code', 'pre', 'kbd', 'samp', 'script', 'style'];

/** @type {import('eslint').Rule.RuleModule} */
const noLiteralTemplateText = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow fixed visible text in Angular templates; use a label constant or a translation.',
      recommended: false,
    },
    schema: [
      {
        type: 'object',
        properties: {
          allow: { type: 'array', items: { type: 'string' } },
          ignoreElements: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      literalText:
        'Fixed visible text "{{text}}". Bind it from a label constant or a translation instead, so every visible text lives in one place.',
    },
  },
  create(context) {
    const parserServices = /** @type {any} */ (context.sourceCode.parserServices);

    if (!parserServices?.convertNodeSourceSpanToLoc) return {};

    const options = context.options[0] ?? {};
    const allowed = new Set(options.allow ?? []);
    const ignoredElements = new Set(options.ignoreElements ?? IGNORED_ELEMENTS);

    /** @param {string} text */
    const isVisibleText = (text) => {
      const trimmed = text.trim();

      return LETTER.test(trimmed) && !allowed.has(trimmed);
    };

    /** @param {any} node @param {string} text */
    const report = (node, text) =>
      context.report({
        loc: parserServices.convertNodeSourceSpanToLoc(node.sourceSpan),
        messageId: 'literalText',
        data: { text: text.trim().replace(/\s+/g, ' ').slice(0, 40) },
      });

    /** @param {any} node */
    const isIgnored = (node) => {
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (typeof parent.name === 'string' && ignoredElements.has(parent.name)) return true;
      }

      return false;
    };

    return {
      /** @param {any} node */
      Text(node) {
        if (isVisibleText(node.value) && !isIgnored(node)) report(node, node.value);
      },
      /** @param {any} node */
      BoundText(node) {
        const strings = node.value?.ast?.strings ?? [];
        const text = strings.find(isVisibleText);

        if (text !== undefined && !isIgnored(node)) report(node, text);
      },
      /** @param {any} node */
      Element(node) {
        if (ignoredElements.has(node.name)) return;

        for (const attribute of node.attributes ?? []) {
          if (VISIBLE_ATTRIBUTES.has(attribute.name) && isVisibleText(attribute.value)) {
            report(attribute, attribute.value);
          }
        }
      },
    };
  },
};

module.exports = noLiteralTemplateText;

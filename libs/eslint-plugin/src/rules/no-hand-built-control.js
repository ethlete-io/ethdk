// @ts-check
'use strict';

/**
 * Flags a hand-built focus ring and a rebuilt `et-button`, in Angular templates and in CSS read through the
 * `ethlete/css` language.
 *
 *   <a class="focus-visible:ring-2">                       ✘ focus ring
 *   <button class="et-button">                             ✘ et-button internals
 *   <button et-button class="[&>.et-button-contents]:gap-1"> ✘ et-button internals
 *   .row:focus-visible { outline: 2px solid red; }         ✘ focus ring
 *   .card .et-button-icon { margin: 0; }                   ✘ et-button internals
 */

const BUTTON_CLASS = /^et-button(?:-contents|-icon|-loader|-loader-spinner)?$/;

const BUTTON_INTERNAL_SELECTOR = /\.et-button-(?:contents|icon|loader)(?![\w-])/;

const FOCUS_VARIANT = /focus/;

const RING_UTILITY = /^(?:ring|outline|shadow)(?:-|$)/;

const FOCUS_SELECTOR = /:focus(?:-visible|-within)?(?![\w-])/;

const RING_PROPERTY = /^(?:outline(?:-color|-width|-style|-offset)?|box-shadow)$/;

const OWN_STYLES = /[\\/]components[\\/]src[\\/]lib[\\/](?:button|focus-ring)[\\/]/;

/**
 * Splits a class token into its variants and its utility at the colons outside brackets.
 *
 * @param {string} token
 */
const segmentsOf = (token) => {
  /** @type {string[]} */
  const segments = [];
  let depth = 0;
  let start = 0;

  for (let i = 0; i < token.length; i++) {
    const char = token[i];

    if (char === '[' || char === '(') depth++;
    else if (char === ']' || char === ')') depth--;
    else if (char === ':' && depth === 0) {
      segments.push(token.slice(start, i));
      start = i + 1;
    }
  }

  segments.push(token.slice(start));

  return segments;
};

/**
 * @param {string} token
 * @returns {'handFocusRing' | 'buttonInternals' | null}
 */
const problemOfClass = (token) => {
  if (BUTTON_CLASS.test(token) || BUTTON_INTERNAL_SELECTOR.test(token)) return 'buttonInternals';

  const segments = segmentsOf(token);
  const utility = (segments.pop() ?? '').replace(/^[!-]+/, '').replace(/!$/, '');

  if (utility === 'outline-none' || !RING_UTILITY.test(utility)) return null;

  return segments.some((variant) => FOCUS_VARIANT.test(variant)) ? 'handFocusRing' : null;
};

/** @param {string} text */
const blankComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));

/**
 * Yields every declaration and every rule prelude with the preludes that enclose it.
 *
 * @param {string} text
 */
function* blocks(text) {
  /** @type {string[]} */
  const preludes = [];
  let segmentStart = 0;
  let parenDepth = 0;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"' || char === "'") {
      const close = text.indexOf(char, i + 1);
      i = close === -1 ? text.length : close;
      continue;
    }

    if (char === '(') parenDepth++;
    else if (char === ')') parenDepth = Math.max(0, parenDepth - 1);

    if (parenDepth > 0) continue;

    if (char === '{') {
      const raw = text.slice(segmentStart, i);
      const prelude = raw.trim();
      yield { kind: /** @type {const} */ ('prelude'), prelude, start: segmentStart + raw.indexOf(prelude) };
      preludes.push(prelude);
      segmentStart = i + 1;
    } else if (char === ';' || char === '}') {
      const segment = text.slice(segmentStart, i);
      const colon = segment.indexOf(':');

      if (colon !== -1 && !segment.trimStart().startsWith('@')) {
        const lead = segment.length - segment.trimStart().length;

        yield {
          kind: /** @type {const} */ ('declaration'),
          property: segment.slice(0, colon).trim(),
          value: segment.slice(colon + 1).trim(),
          start: segmentStart + lead,
          text: segment.trim(),
          preludes: [...preludes],
        };
      }

      if (char === '}') preludes.pop();
      segmentStart = i + 1;
    }
  }
}

/** @type {import('eslint').Rule.RuleModule} */
const noHandBuiltControl = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Disallow hand-built focus rings and rebuilt `et-button` internals; use `etFocusRing` and `et-button`.',
      recommended: false,
    },
    schema: [],
    messages: {
      handFocusRing:
        "'{{text}}' builds a focus ring by hand. Put `etFocusRing` on the element and tune it with `--et-focus-ring-offset`, `--et-focus-ring-width` or `--et-focus-ring-color`.",
      buttonInternals:
        "'{{text}}' rebuilds or reaches into the internals of `et-button`. Use the `et-button` component and style it through its inputs and `--et-button-*` tokens.",
    },
  },
  create(context) {
    if (OWN_STYLES.test(context.filename)) return {};

    const sourceCode = context.sourceCode;
    const parserServices = /** @type {any} */ (sourceCode.parserServices);

    if (parserServices?.convertNodeSourceSpanToLoc) {
      /**
       * @param {any} node
       * @param {string[]} tokens
       */
      const checkTokens = (node, tokens) => {
        for (const token of tokens) {
          const messageId = problemOfClass(token);

          if (messageId) {
            context.report({
              loc: parserServices.convertNodeSourceSpanToLoc(node.sourceSpan),
              messageId,
              data: { text: token },
            });
          }
        }
      };

      /** @param {string} source */
      const literalTokensOf = (source) =>
        [...source.matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)].flatMap((match) =>
          (match[1] ?? match[2] ?? match[3] ?? '').split(/\s+/).filter(Boolean),
        );

      /** @param {any} node */
      const checkElement = (node) => {
        for (const attribute of node.attributes ?? []) {
          if (attribute.name === 'class') checkTokens(attribute, String(attribute.value).split(/\s+/).filter(Boolean));
        }

        for (const input of node.inputs ?? []) {
          const key = input.keySpan?.toString() ?? input.name;

          if (key.startsWith('class.')) checkTokens(input, [key.slice('class.'.length)]);
          else if (key === 'class' || key === 'ngClass') {
            checkTokens(input, literalTokensOf(input.valueSpan?.toString() ?? ''));
          }
        }
      };

      return { Element: checkElement, Template: checkElement };
    }

    return {
      Root() {
        const text = blankComments(sourceCode.text);

        /**
         * @param {'handFocusRing' | 'buttonInternals'} messageId
         * @param {number} start
         * @param {string} reported
         */
        const report = (messageId, start, reported) =>
          context.report({
            messageId,
            data: { text: reported },
            loc: {
              start: sourceCode.getLocFromIndex(start),
              end: sourceCode.getLocFromIndex(start + reported.length),
            },
          });

        for (const block of blocks(text)) {
          if (block.kind === 'prelude') {
            if (!block.prelude.startsWith('@') && BUTTON_INTERNAL_SELECTOR.test(block.prelude)) {
              report('buttonInternals', block.start, block.prelude);
            }
            continue;
          }

          const inFocus = block.preludes.some((prelude) => !prelude.startsWith('@') && FOCUS_SELECTOR.test(prelude));

          if (inFocus && RING_PROPERTY.test(block.property) && block.value !== 'none' && block.value !== '0') {
            report('handFocusRing', block.start, block.text);
          }
        }
      },
    };
  },
};

module.exports = noHandBuiltControl;

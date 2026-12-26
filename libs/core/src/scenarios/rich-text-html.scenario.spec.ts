import { ɵDominoAdapter } from '@angular/platform-server';
import { sanitizeRichTextHtml } from '../index';
import { useScenario } from './harness';

const ALLOWED_OUTPUT =
  /^(?:[^<>]|<\/?[a-z][a-z0-9]*>|<[a-z][a-z0-9]*(?: (?:href|target|rel|src|alt|start|colspan|rowspan|style)="[^"<>]*")+>)*$/;

const FORBIDDEN_TAG =
  /<\/?(?:script|style|iframe|svg|math|template|noscript|object|embed|form|input|button|title|textarea|select|xmp|meta|link|base)\b/i;

const expectSafe = (html: string) => {
  const result = sanitizeRichTextHtml(html);

  expect(result, html).toMatch(ALLOWED_OUTPUT);
  expect(result, html).not.toMatch(FORBIDDEN_TAG);
  expect(sanitizeRichTextHtml(result), html).toBe(result);

  const body = new DOMParser().parseFromString(`<!doctype html><body>${result}`, 'text/html').body;

  // Serializers differ in whether they escape `<` and `>` in attributes.
  const comparable = (markup: string) => markup.replace(/&lt;/g, '<').replace(/&gt;/g, '>');

  expect(comparable(body.innerHTML), html).toBe(comparable(result.replace(/(<pre[^>]*>)\n/g, '$1')));

  for (const element of Array.from(body.querySelectorAll('[href], [src]'))) {
    const url = new URL(element.getAttribute('href') ?? element.getAttribute('src') ?? '', 'https://base.test');

    expect(['http:', 'https:', 'mailto:', 'tel:', 'data:'], html).toContain(url.protocol);
    if (url.protocol === 'data:') expect(element.localName, html).toBe('img');
  }

  return result;
};

describe('sanitizeRichTextHtml scenarios', () => {
  const scenario = useScenario();

  it('keeps the formatting of rich text exactly as it is stored', () => {
    scenario();

    for (const html of [
      '<h1>One</h1><h2>Two</h2><h3>Three</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6>',
      '<p>first</p><p><br></p><p></p><p>&nbsp;</p><p>second</p>',
      '<ul><li>a<ol start="3"><li>b</li></ol></li><li><p>c</p></li></ul>',
      '<p><strong>a</strong><b>b</b><em>c</em><i>d</i><u>e</u><s>f</s><del>g</del><sub>h</sub><sup>i</sup><code>j</code></p>',
      '<p><a href="https://a.test/?a=1&amp;b=2">a</a> <a href="mailto:a@b.test">b</a> <a href="tel:+49">c</a> <a href="/d">d</a> <a href="#e">e</a></p>',
      '<p><a href="https://a.test" target="_blank" rel="noopener noreferrer">new tab</a></p>',
      '<p><img src="https://a.test/a.png" alt="A &quot;b&quot;"></p><hr>',
      '<blockquote>a<blockquote>b</blockquote></blockquote><pre><code>a  b\n\n  c &lt;b&gt;</code></pre>',
      '<table><caption>T</caption><thead><tr><th colspan="2">h</th></tr></thead><tbody>\n<tr><td rowspan="2">a</td><td style="text-align: right;">b</td></tr></tbody></table>',
      '<p style="text-align: center;">a <span style="color: rgb(230, 0, 0); background-color: #ff0;">b</span></p>',
      'plain "text" with \'quotes\', 1 &lt; 2 &amp; no tag style="color: red"',
    ]) {
      expect(expectSafe(html)).toBe(html);
    }
  });

  it('drops an unknown tag and keeps its text', () => {
    scenario();

    expect(expectSafe('<p>a <font size="7">b <custom-tag>c</custom-tag></font></p>')).toBe('<p>a b c</p>');
    expect(expectSafe('<section><p>a</p></section><button>b</button><form>c<input value="d"></form>')).toBe(
      '<p>a</p>bc',
    );
    expect(expectSafe('<p><span>a</span><a>b</a><a href="javascript:x">c</a></p>')).toBe('<p>abc</p>');
  });

  it('removes active and foreign elements with their content', () => {
    scenario();

    for (const tag of ['script', 'style', 'iframe', 'svg', 'math', 'template', 'noscript', 'object', 'textarea']) {
      expect(expectSafe(`<p>a</p><${tag}>gone</${tag}><p>b</p>`), tag).toBe('<p>a</p><p>b</p>');
      expectSafe(`<p>a</p><${tag}><img src=x onerror=alert(1)><p>b`);
    }

    expect(expectSafe('<p>a<!-- <img src=x onerror=alert(1)> --><?xml x?><![CDATA[y]]>b</p>')).toBe('<p>ab</p>');
  });

  it('keeps no attribute outside the list', () => {
    scenario();

    expect(
      expectSafe(
        '<p id="a" class="b" onclick="c" data-d="e" dir="rtl" xml:base="f" is="g">x</p><img src="https://a.test/a.png" srcset="b" onerror="c" onload="d" usemap="#e" width="9">',
      ),
    ).toBe('<p>x</p><img src="https://a.test/a.png" alt="">');
    expect(expectSafe('<p/onclick=alert(1)//>x</p><a/href="/b"/onfocus=alert(1)/autofocus>y</a>')).toBe(
      '<p>x</p><a href="/b">y</a>',
    );
    expect(expectSafe('<a href="/a" target="_self" rel="opener" ping="//b">x</a>')).toBe('<a href="/a">x</a>');
    expect(expectSafe('<a href="/a" target="_BLANK" rel="opener">x</a>')).toBe(
      '<a href="/a" target="_blank" rel="noopener noreferrer">x</a>',
    );
    expect(expectSafe('<body onload="alert(1)" style="color: red"><p>x</p></body>')).toBe('<p>x</p>');
  });

  it('refuses script URLs however they are written', () => {
    scenario();

    for (const url of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' \u0001\u001f javascript:alert(1)',
      'java\nscript:alert(1)',
      'java&Tab;script&colon;alert(1)',
      'java&#9;script:alert(1)',
      'java&#x0D;script:alert(1)',
      '&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;alert(1)',
      '&#x6A&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3A;alert(1)',
      'java\u{FDD0}script:alert(1)',
      '\u{FDD0}javascript:alert(1)',
      'java&#xFDD0;script:alert(1)',
      'vbscript:x',
      'data:text/html,<script>alert(1)</script>',
      'data:image/svg+xml,<svg onload=alert(1)>',
    ]) {
      expect(expectSafe(`<a href="${url}">x</a>`), url).toBe('x');
      expect(expectSafe(`<img src="${url}">`), url).toBe('');
    }

    expect(expectSafe('<a href="data:image/png;base64,AA">x</a>')).toBe('x');
    expect(expectSafe('<img src="data:image/png;base64,AA">')).toBe('<img src="data:image/png;base64,AA" alt="">');
  });

  it('keeps only alignment, text colour and background of a style', () => {
    scenario();

    const styled = (style: string) => expectSafe(`<p style="${style}">x</p>`);

    expect(styled('position:fixed;inset:0;COLOR:Red !important;font-size:99px;margin:0;text-align:CENTER')).toBe(
      '<p style="color: Red; text-align: center;">x</p>',
    );
    expect(styled('background: #ff000080')).toBe('<p style="background-color: #ff000080;">x</p>');
    expect(styled('color: hsl(120deg 50% 50% / 0.5); background-color: oklch(0.7 0.1 20)')).toBe(
      '<p style="color: hsl(120deg 50% 50% / 0.5); background-color: oklch(0.7 0.1 20);">x</p>',
    );

    for (const style of [
      'background: url(https://a.test/a.png)',
      'background: red url(//a.test)',
      'background-color: u\\72l(//a.test)',
      'background-image: url(//a.test)',
      'color: expression(alert(1))',
      'color: exp/**/ression(alert(1))',
      'color: var(--x)',
      'color: rgb(url(//a.test))',
      'color: red&#125; * { color: blue',
      'color: red/*',
      'behavior: url(#x)',
      '-moz-binding: url(//a.test)',
      '--x: red',
      'text-align: center url(//a.test)',
      'co\\6cor: red',
    ]) {
      expect(styled(style), style).toBe('<p>x</p>');
    }

    expect(expectSafe('<strong style="text-align: center; color: red">x</strong>')).toBe(
      '<strong style="color: red;">x</strong>',
    );
  });

  it('turns the alignment class of the editor into a style', () => {
    scenario();

    expect(expectSafe('<h2 class="x et-rte-align-right">a</h2><p class="et-rte-align-evil">b</p>')).toBe(
      '<h2 style="text-align: right;">a</h2><p>b</p>',
    );
  });

  it('holds against mutation, namespace and broken-markup bypasses', () => {
    scenario();

    for (const html of [
      '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;">',
      '<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>',
      '<svg></p><style><a id="</style><img src=1 onerror=alert(1)>">',
      '<svg><p><style><!--</style><img src=x onerror=alert(1)>--></style>',
      '<svg><foreignObject><p>a</p><iframe srcdoc="<script>alert(1)</script>"></foreignObject></svg>',
      '<svg><animate attributeName=href values=javascript:alert(1) /><a><text>x</text></a></svg>',
      '<svg><a xlink:href="javascript:alert(1)">x</a></svg><math href="javascript:alert(1)">y</math>',
      '<math><annotation-xml encoding="text/html"><img src=x onerror=alert(1)></annotation-xml></math>',
      '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
      '<noscript><style></noscript><img src=x onerror=alert(1)></style>',
      '<template><img src=x onerror=alert(1)></template><template><template></template><script>x</script>',
      '<textarea></textarea><img src=x onerror=alert(1)></textarea>',
      '<title></title><img src=x onerror=alert(1)></title>',
      '<xmp><p title="</xmp><img src=x onerror=alert(1)>">',
      '<noembed></noembed><img src=x onerror=alert(1)></noembed>',
      '<select><style></select><img src=x onerror=alert(1)></style>',
      '<scr<script>ipt>alert(1)</scr</script>ipt>',
      '<<script>alert(1);//<</script>',
      '<img """><script>alert("x")</script>">',
      '<img src=x onerror=alert(1)//',
      '<p title="><img src=x onerror=alert(1)>',
      '<img src="x` `<script>alert(1)</script>"` `>',
      '<p>&lt;img src=x onerror=alert(1)&gt;</p>',
      '<p>&amp;lt;script&amp;gt;</p>',
      '<img alt="&quot;><script>alert(1)</script>" src="a">',
      '<!--><img src=x onerror=alert(1)>--><!--!> <img src=x onerror=alert(1)> -->',
      '<scr\0ipt>alert(1)</scr\0ipt><p\0onclick=x>y</p>',
      '<plaintext><img src=x onerror=alert(1)>',
      '</body></html><script>alert(1)</script><frameset onload=alert(1)>',
      '<frameset><frame src="javascript:alert(1)"></frameset>',
      '<isindex type=image src=1 onerror=alert(1)><base href="javascript:/"><meta http-equiv=refresh content="0;javascript:x">',
      '<a href="/a"><table><tr><td><a href="/b">x</a></td></tr></table></a>',
      '<style\u{FDD0}>a</style><\u{FDD0}script>alert(1)</script><p \u{FDD0}style="behavior:url(x)">y</p>',
      '<style></style ="x"><p>a</p>',
    ]) {
      expectSafe(html);
    }
  });

  it('cannot be led astray by form fields named like DOM properties', () => {
    scenario();

    for (const name of [
      ...['firstChild', 'nextSibling', 'parentNode', 'childNodes', 'nodeType', 'nodeName'],
      ...['localName', 'namespaceURI', 'attributes', 'getAttribute', 'ownerDocument'],
    ]) {
      expect(
        expectSafe(`<form onclick=alert(1)><input name="${name}"><input name="${name}"></form><p>after</p>`),
        name,
      ).toBe('<p>after</p>');
    }
  });

  it('leaves a nesting that a parser keeps after it dropped the tags between', () => {
    scenario();

    expect(expectSafe('<p>a<button><p>b</p></button>c</p>')).toBe('<p>abc</p>');
    expect(expectSafe('<h1><font><h2>a</h2></font></h1>')).toBe('<h1>a</h1>');
    expect(expectSafe('<ul><li>a<section><li>b</li></section></li></ul>')).toBe('<ul><li>ab</li></ul>');
    expect(expectSafe('<pre>\n\n\na</pre>')).toBe('<pre>\n\n\na</pre>');
    expect(expectSafe('<p>text<table><tr><td>a</td></tr></table>')).toBe(
      '<p>text</p><table><tbody><tr><td>a</td></tr></tbody></table>',
    );
    expect(expectSafe('<p>a&#13;b</p>')).toBe('<p>a\nb</p>');
  });

  it('reads deep nesting and long hostile input in time', () => {
    scenario();

    expect(expectSafe(`${'<b>'.repeat(3000)}x`)).toBe(`${'<b>'.repeat(100)}x${'</b>'.repeat(100)}`);

    const started = process.hrtime.bigint();

    sanitizeRichTextHtml(`<a ${'a="x" '.repeat(20_000)}//`);
    sanitizeRichTextHtml(`<p style="${'color:'.repeat(20_000)}">x`);
    sanitizeRichTextHtml(`<p style="color: rgb(${'1 '.repeat(20_000)}">x`);
    sanitizeRichTextHtml(` style${' '.repeat(20_000)}`.repeat(5));

    expect(Number(process.hrtime.bigint() - started) / 1e6).toBeLessThan(5000);
  });

  it('neither loads nor runs anything while it reads', () => {
    scenario();

    const image = vi.spyOn(HTMLImageElement.prototype, 'src', 'set');
    const children = document.querySelectorAll('*').length;

    sanitizeRichTextHtml(
      '<img src="https://a.test/a.png" onerror="window.pwned = 1"><script>window.pwned = 1</script>',
    );

    expect(image).not.toHaveBeenCalled();
    expect('pwned' in window).toBe(false);
    expect(document.querySelectorAll('*').length).toBe(children);
    image.mockRestore();
  });

  it('gives a stable and safe result for random markup', () => {
    scenario();

    const parts = [
      ...['p', 'h1', 'h2', 'ul', 'li', 'a href=/x', 'b', 'span style=color:red', 'table', 'tr', 'td', 'caption', 'pre'],
      ...['blockquote', 'div', 'button', 'section', 'form', 'svg', 'math', 'mtext', 'style', 'noscript', 'template'],
      ...['select', 'option', 'dd', 'center', 'font', 'nobr', 'marquee', 'foreignObject', 'title', 'colgroup', 'col'],
      ...[
        'tbody',
        'thead',
        'th',
        'code',
        'br',
        'hr',
        'img src=/x onerror=x',
        'input',
        'script',
        'object',
        'ruby',
        'rt',
      ],
    ];
    const text = ['x', ' ', '\n', '&nbsp;', '&#13;', '<!--', '-->', '"', '&lt;', ']]>', '<![CDATA[', '\0', '>'];
    let seed = 7;
    const random = (max: number) => {
      seed = (seed * 48271) % 2147483647;

      return seed % max;
    };

    for (let run = 0; run < 400; run++) {
      const html = Array.from({ length: 3 + random(18) }, () => {
        const kind = random(5);
        const part = parts[random(parts.length)] ?? '';

        return kind < 3 ? `<${part}>` : kind === 3 ? `</${part.split(' ')[0]}>` : text[random(text.length)];
      }).join('');

      expectSafe(html);
    }
  });

  it('works on the server with the document it is given', () => {
    scenario();

    const html =
      '<p onclick=x style="text-align:center">a<svg><script>b</script></svg><font>c</font></p><a href="java&#9;script:x">d</a><p><br></p>';
    const expected = '<p style="text-align: center;">ac</p>d<p><br></p>';
    const server = new ɵDominoAdapter().createHtmlDocument();

    vi.stubGlobal('DOMParser', undefined);

    try {
      expect(sanitizeRichTextHtml(html, { document: server })).toBe(expected);
      expect(() => sanitizeRichTextHtml(html)).toThrow('`document`');
    } finally {
      vi.unstubAllGlobals();
    }

    expect(sanitizeRichTextHtml(html)).toBe(expected);
  });
});

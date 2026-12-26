import { htmlToMarkdown, isSafeLinkUrl, isSafeUrl, MARKDOWN_VERBATIM_ATTR, markdownToHtml } from '../index';
import { useScenario } from './harness';

const roundTrip = (html: string) => markdownToHtml(htmlToMarkdown(html));

describe('markdown scenarios', () => {
  const scenario = useScenario();

  it('keeps Markdown syntax typed as text literal through a save and a reload', () => {
    scenario();

    const typed: [html: string, stored: string][] = [
      ['<p>- not a list</p>', '\\- not a list'],
      ['<p>+ not a list</p>', '\\+ not a list'],
      ['<p>* not a list</p>', '\\* not a list'],
      ['<p>1. not a list</p>', '1\\. not a list'],
      ['<p># not a heading</p>', '\\# not a heading'],
      ['<p>&gt; not a quote</p>', '\\> not a quote'],
      ['<p>---</p>', '\\---'],
      [
        '<p>**not bold** and _not italic_ and ~~not struck~~</p>',
        '\\*\\*not bold\\*\\* and \\_not italic\\_ and \\~\\~not struck\\~\\~',
      ],
      ['<p>`not code` and [not](a-link)</p>', '\\`not code\\` and \\[not\\](a-link)'],
      ['<p>&lt;u&gt;not underlined&lt;/u&gt;</p>', '\\<u>not underlined\\</u>'],
      ['<p>first<br>- second<br># third</p>', 'first  \n\\- second  \n\\# third'],
      ['<blockquote>&gt; one level</blockquote>', '> \\> one level'],
      ['<ul><li>- item</li></ul>', '- - item'],
      ['<p>| a | b |<br>--- | ---</p>', '\\| a | b |  \n\\--- | ---'],
    ];

    for (const [html, stored] of typed) {
      expect(htmlToMarkdown(html)).toBe(stored);
      expect(roundTrip(html)).toBe(html);
    }
  });

  it('leaves ordinary text and formatting unescaped', () => {
    scenario();

    const clean = '<p>snake_case, 2 * 3, #tag, 5 - 3, a &lt; b, -5 and 3.14</p>';

    expect(htmlToMarkdown(clean)).toBe('snake_case, 2 * 3, #tag, 5 - 3, a < b, -5 and 3.14');
    expect(roundTrip(clean)).toBe(clean);
    expect(htmlToMarkdown('<h2><strong>Plan</strong></h2><ul><li>one</li></ul>')).toBe('## **Plan**\n\n- one');
  });

  it('round-trips backslashes that are already in the text', () => {
    scenario();

    const html = '<p>C:\\temp\\ and \\*kept\\* and \\\\</p>';

    expect(htmlToMarkdown(html)).toBe('C:\\\\temp\\\\ and \\\\\\*kept\\\\\\* and \\\\\\\\');
    expect(roundTrip(html)).toBe(html);
  });

  it('never escapes the content of code spans and code blocks', () => {
    scenario();

    const span = '<p>run <code>**x** [a](b) \\n _y_</code> now</p>';

    expect(htmlToMarkdown(span)).toBe('run `**x** [a](b) \\n _y_` now');
    expect(roundTrip(span)).toBe(span);

    const block = '<pre><code class="language-md">- a\n# b\n**c** \\d</code></pre>';

    expect(htmlToMarkdown(block)).toBe('```md\n- a\n# b\n**c** \\d\n```');
    expect(roundTrip(block)).toBe(block);
  });

  it('writes text marked verbatim without escaping it', () => {
    scenario();

    const html = `<p>a_ <span ${MARKDOWN_VERBATIM_ATTR}="">{{user:_x*y}}</span> *b <span ${MARKDOWN_VERBATIM_ATTR}>&lt;[c]&gt;</span></p>`;

    expect(htmlToMarkdown(html)).toBe('a\\_ {{user:_x*y}} \\*b <[c]>');
    expect(
      markdownToHtml(htmlToMarkdown(`<p><span ${MARKDOWN_VERBATIM_ATTR}="">{{user:_first_name}}</span></p>`)),
    ).toBe('<p>{{user:_first_name}}</p>');
  });

  it('leaves text matching the verbatim pattern out of Markdown parsing', () => {
    scenario();

    const verbatim = /\{\{[a-z]+:[^}]+\}\}/;
    const markdown = '{{field:_a_b_}} *b* {{field:__x__}} {{field:\\*<y>}}';

    expect(markdownToHtml(markdown, { verbatim })).toBe(
      '<p>{{field:_a_b_}} <em>b</em> {{field:__x__}} {{field:\\*&lt;y&gt;}}</p>',
    );
    expect(markdownToHtml('- {{field:__x__}}\n- `{{field:_a_}}`', { verbatim })).toBe(
      '<ul><li>{{field:__x__}}</li><li><code>{{field:_a_}}</code></li></ul>',
    );
    expect(markdownToHtml(markdown)).toBe(
      '<p>{{field:<em>a_b</em>}} <em>b</em> {{field:<strong>x</strong>}} {{field:*&lt;y&gt;}}</p>',
    );
  });

  it('escapes link labels but not link targets', () => {
    scenario();

    const html = '<p><a href="https://example.com/a_b_c?x=*">[see] *docs*</a></p>';

    expect(htmlToMarkdown(html)).toBe('[\\[see\\] \\*docs\\*](https://example.com/a_b_c?x=*)');
    expect(roundTrip(html)).toBe(html);
  });

  it('keeps the whole url of a link or image through a round trip', () => {
    scenario();

    for (const url of [
      'https://en.wikipedia.org/wiki/Foo_(bar)',
      'https://a.dev/a__b__c.pdf',
      'https://a.dev/*a*/~~b~~/_c_',
      'https://a.dev/(a(b)c)__d__',
      'https://a.dev/a)b',
      'https://a.dev/a(b',
    ]) {
      const link = `<p><a href="${url}">docs</a>, <strong><a href="${url}">bold</a></strong> (x)</p>`;
      const image = `<p><img src="${url}" alt="shot"></p>`;
      const linkedImage = `<p><a href="${url}"><img src="${url}" alt="shot"></a></p>`;

      for (const html of [link, image, linkedImage]) expect(roundTrip(html)).toBe(html);
    }

    expect(htmlToMarkdown('<a href="https://a.dev/Foo_(bar)__x__">docs</a>')).toBe(
      '[docs](https://a.dev/Foo_(bar)__x__)',
    );
    expect(markdownToHtml('([docs](https://a.dev/x_(y))) and [**b**](/z)')).toBe(
      '<p>(<a href="https://a.dev/x_(y)">docs</a>) and <a href="/z"><strong>b</strong></a></p>',
    );
  });

  it('refuses a script url whose scheme is hidden behind a backslash escape', () => {
    scenario();

    for (const markdown of [
      '[x](javascript\\:alert(1))',
      '[x](javascript\\:alert)',
      '<a href="javascript\\:alert(1)" target="_blank">x</a>',
      '<a href="/a" target="_blank">[x](javascript\\:alert(1))</a>',
      '![x](javascript\\:alert(1))',
    ]) {
      expect(markdownToHtml(markdown)).not.toMatch(/(?:href|src)="javascript/);
    }

    expect(markdownToHtml('[x](https\\://a.dev/a\\_b)')).toBe('<p><a href="https://a.dev/a_b">x</a></p>');
  });

  it('keeps a pipe inside its table cell through a round trip', () => {
    scenario();

    const table = (cell: string) =>
      `<table><thead><tr><th>A</th><th>${cell}</th></tr></thead><tbody><tr><td>${cell}</td><td>b</td></tr></tbody></table>`;

    expect(htmlToMarkdown(table('x|y'))).toBe('| A | x\\|y |\n| --- | --- |\n| x\\|y | b |');

    for (const cell of [
      'x|y',
      '|',
      '| lead',
      'back\\|slash\\',
      '<strong>x|y</strong> | z',
      '<code>a|b \\| c||d</code>',
      '<u>x|y</u>',
      '<a href="/a|b">x|y</a>',
      '<a href="/a|b" target="_blank" rel="noopener noreferrer">x|y</a>',
      '<img src="/a|b.png" alt="x|y">',
    ]) {
      expect(roundTrip(table(cell))).toBe(table(cell));
    }

    expect(htmlToMarkdown('<p>x|y</p>')).toBe('x|y');
  });

  it('keeps only the text of a link whose url scheme is not safe', () => {
    scenario();

    for (const href of [
      'javascript:steal()',
      ' JaVaScRiPt:steal()',
      'java\tscript:steal()',
      '&#106;avascript:steal()',
      'data:text/html,x',
      'vbscript:x',
      'file:///etc/passwd',
    ]) {
      expect(htmlToMarkdown(`<p><a href="${href}">x</a></p>`)).toBe('x');
      expect(htmlToMarkdown(`<p><a href="${href}" target="_blank">x</a></p>`)).toBe('x');
      expect(isSafeLinkUrl(href)).toBe(false);
    }

    for (const href of [
      'https://a.dev',
      'http://a.dev',
      'mailto:a@b.dev',
      'tel:+49123',
      '/docs',
      '../up',
      '#top',
      '?q=1',
    ]) {
      expect(htmlToMarkdown(`<p><a href="${href}">x</a></p>`)).toBe(`[x](${href})`);
      expect(isSafeLinkUrl(href)).toBe(true);
    }
  });

  it('renders a markdown link the link editor would refuse as its text', () => {
    scenario();

    for (const href of ['file:///etc/passwd', 'intent://scan#Intent;end', 'ftp://a.dev/f']) {
      expect(isSafeLinkUrl(href)).toBe(false);
      expect(markdownToHtml(`[docs](${href})`)).toBe('<p>docs</p>');
      expect(markdownToHtml(`<a href="${href}" target="_blank">docs</a>`)).toBe('<p>docs</p>');
    }

    expect(markdownToHtml('[docs](https://a.dev)')).toBe('<p><a href="https://a.dev">docs</a></p>');
  });

  it('refuses image sources that can run script and keeps real images', () => {
    scenario();

    for (const src of ['javascript:alert(1)', ' JaVa\tScript:alert(1)', 'vbscript:x', 'data:text/html,<b>x</b>']) {
      expect(isSafeUrl(src)).toBe(false);
    }

    for (const src of ['https://a.dev/i.png', '/i.png', 'data:image/png;base64,AAAA']) {
      expect(isSafeUrl(src)).toBe(true);
    }
  });

  it('keeps the start number of an ordered list through a round trip', () => {
    scenario();

    expect(htmlToMarkdown('<ol start="3"><li>a</li><li>b</li></ol>')).toBe('3. a\n4. b');
    expect(markdownToHtml('3. a\n4. b')).toBe('<ol start="3"><li>a</li><li>b</li></ol>');
    expect(markdownToHtml('1. a\n2. b')).toBe('<ol><li>a</li><li>b</li></ol>');
    expect(roundTrip('<ol start="5"><li>a<ol start="2"><li>b</li></ol></li></ol>')).toBe(
      '<ol start="5"><li>a<ol start="2"><li>b</li></ol></li></ol>',
    );
  });

  it('keeps the text of a list item that goes on in the next line', () => {
    scenario();

    const wrapped: [markdown: string, html: string][] = [
      ['- a\n  continued', '<ul><li>a continued</li></ul>'],
      ['- a\ncontinued\n- b', '<ul><li>a continued</li><li>b</li></ul>'],
      ['1. a **b\n   c** d\n2. e', '<ol><li>a <strong>b c</strong> d</li><li>e</li></ol>'],
      ['- a\n  - b\n    more\n- c', '<ul><li>a<ul><li>b more</li></ul></li><li>c</li></ul>'],
      ['- born in\n  1986.', '<ul><li>born in 1986.</li></ul>'],
      ['- a\n```\ncode\n```\n- b', '<ul><li>a <pre><code>code</code></pre></li><li>b</li></ul>'],
      ['- a\n---\n- b', '<ul><li>a</li></ul>\n<hr>\n<ul><li>b</li></ul>'],
    ];

    for (const [markdown, html] of wrapped) {
      expect(markdownToHtml(markdown)).toBe(html);
      expect(roundTrip(html)).toBe(html);
    }
  });

  it('keeps the rest of a list after a step back to an indent it has not seen', () => {
    scenario();

    expect(markdownToHtml('- a\n    - b\n  - c\n- d')).toBe(
      '<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>',
    );
    expect(markdownToHtml('1. a\n   - b\n       - c\n     - d\n2. e')).toBe(
      '<ol><li>a<ul><li>b<ul><li>c</li><li>d</li></ul></li></ul></li><li>e</li></ol>',
    );
  });

  it('indents a nested list by the width of its parent marker', () => {
    scenario();

    const stored: [html: string, markdown: string][] = [
      ['<ol><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ol>', '1. a\n   - b\n     - c\n2. d'],
      [
        '<ol start="9"><li>a<ol><li>b</li></ol></li><li>c<ul><li>d</li></ul></li></ol>',
        '9. a\n   1. b\n10. c\n    - d',
      ],
      ['<ul><li>a<ol><li>b</li></ol></li></ul>', '- a\n  1. b'],
    ];

    for (const [html, markdown] of stored) {
      expect(htmlToMarkdown(html)).toBe(markdown);
      expect(markdownToHtml(markdown)).toBe(html);
    }
  });

  it('reads a title underlined with === or --- as a heading', () => {
    scenario();

    const stored: [markdown: string, html: string][] = [
      ['Title\n===', '<h1>Title</h1>'],
      ['Title\n---\ntext\n\nmore', '<h2>Title</h2>\n<p>text</p>\n<p>more</p>'],
      [
        'A **b**\n=====\ntext\nand on\n-------- \n- c',
        '<h1>A <strong>b</strong></h1>\n<h2>text and on</h2>\n<ul><li>c</li></ul>',
      ],
      ['- a\n---\nTitle\n===', '<ul><li>a</li></ul>\n<hr>\n<h1>Title</h1>'],
      ['- a\n---', '<ul><li>a</li></ul>\n<hr>'],
      ['text\n\n---\n\ntext', '<p>text</p>\n<hr>\n<p>text</p>'],
      ['> a\n---', '<blockquote>a<br>---</blockquote>'],
      ['| a |\n| --- |\n| b |', '<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>b</td></tr></tbody></table>'],
      ['```\nTitle\n===\n```', '<pre><code>Title\n===</code></pre>'],
      ['Tom\n--', '<p>Tom<br>--</p>'],
      ['Title\n\\===', '<p>Title<br>===</p>'],
    ];

    for (const [markdown, html] of stored) expect(markdownToHtml(markdown)).toBe(html);
  });

  it('keeps typed underlines and a rule after bare text what they are', () => {
    scenario();

    for (const html of ['<p>Title<br>===</p>', '<p>Title<br>-----</p>', '<p>a = b<br>== c</p>']) {
      expect(roundTrip(html)).toBe(html);
    }

    expect(roundTrip('<p>Title<br>&nbsp;---</p>')).toBe('<p>Title<br> ---</p>');
    expect(htmlToMarkdown('<p>===</p>')).toBe('\\===');
    expect(htmlToMarkdown('<p>a = b</p>')).toBe('a = b');
    expect(roundTrip('a<hr>b')).toBe('<p>a</p>\n<hr>\n<p>b</p>');
  });

  it('reads text between single tildes as struck, and stores a typed tilde as text', () => {
    scenario();

    expect(markdownToHtml('~old~ (~a b~), ~~both~~')).toBe('<p><del>old</del> (<del>a b</del>), <del>both</del></p>');

    for (const text of ['~5 km and ~10 km', '10~20 or 30~40', 'ä~b~ö', '~/a:~/b', 'a ~ b ~ c', '~~~']) {
      expect(markdownToHtml(text)).toBe(`<p>${text}</p>`);
    }

    expect(htmlToMarkdown('<p>~old~ and a ~ b</p>')).toBe('\\~old\\~ and a ~ b');
    expect(roundTrip('<p>~old~ and a ~ b</p>')).toBe('<p>~old~ and a ~ b</p>');
    expect(htmlToMarkdown(markdownToHtml('~old~'))).toBe('~~old~~');
  });

  it('stores a line break as a hard break that other Markdown renderers keep', () => {
    scenario();

    const written: [html: string, markdown: string][] = [
      ['<p>a<br>b</p>', 'a  \nb'],
      ['a <br>b', 'a  \nb'],
      ['<p>a<br><br>b</p>', 'a\n\nb'],
      ['<p><br>a<br></p><p>b<br></p>', 'a\n\nb'],
      ['<blockquote>a<br>b<br><br>c</blockquote>', '> a  \n> b\n> \n> c'],
      ['<blockquote><p>a<br>b</p><p>c</p></blockquote>', '> a  \n> b\n> c'],
      ['<p>C:\\<br>b</p>', 'C:\\\\  \nb'],
      ['<p>x</p><pre>a<br>b</pre>', 'x\n\n```\na\nb\n```'],
      ['<ul><li>a<br>b</li></ul>', '- a b'],
    ];

    for (const [html, markdown] of written) expect(htmlToMarkdown(html)).toBe(markdown);

    expect(roundTrip('<p>a<br>b</p>')).toBe('<p>a<br>b</p>');
    expect(roundTrip('<blockquote>a<br>b<br><br>c</blockquote>')).toBe('<blockquote>a<br>b<br><br>c</blockquote>');
    expect(roundTrip('<p>C:\\<br>b</p>')).toBe('<p>C:\\<br>b</p>');
  });

  it('reads a hard break written as two spaces or as a backslash', () => {
    scenario();

    const stored: [markdown: string, html: string][] = [
      ['a  \nb', '<p>a<br>b</p>'],
      ['a\\\nb', '<p>a<br>b</p>'],
      ['a\nb', '<p>a<br>b</p>'],
      ['a\\\\\nb', '<p>a\\<br>b</p>'],
      ['a\\', '<p>a\\</p>'],
      ['> a\\\n> b', '<blockquote>a<br>b</blockquote>'],
      ['- a  \n  b\\\n  c\n- d', '<ul><li>a b c</li><li>d</li></ul>'],
      ['1. a  \n   b', '<ol><li>a b</li></ol>'],
      ['- a\n  b', '<ul><li>a b</li></ul>'],
      ['a\\\nb\n===', '<h1>a b</h1>'],
      ['```\na\\\nb\n```', '<pre><code>a\\\nb</code></pre>'],
    ];

    for (const [markdown, html] of stored) {
      expect(markdownToHtml(markdown)).toBe(html);
      expect(roundTrip(html)).toBe(html);
    }
  });

  it('reads a line of only spaces as a blank line', () => {
    scenario();

    const stored: [markdown: string, html: string][] = [
      ['a\n \nb', '<p>a</p>\n<p>b</p>'],
      ['a  \n\t\n  \nb', '<p>a</p>\n<p>b</p>'],
      ['> a\n \nb', '<blockquote>a</blockquote>\n<p>b</p>'],
      ['> a\n> \n> b', '<blockquote>a<br><br>b</blockquote>'],
      ['a\n \n- b', '<p>a</p>\n<ul><li>b</li></ul>'],
      ['1. b\n \n2. c', '<ol><li>b</li><li>c</li></ol>'],
      ['```\na\n \nb\n```', '<pre><code>a\n \nb</code></pre>'],
      ['<p class="et-rte-align-center">a\n \nb</p>', '<p class="et-rte-align-center">a\n \nb</p>'],
      [
        '| a |\n| --- |\n| b |\n \nc',
        '<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>b</td></tr></tbody></table>\n<p>c</p>',
      ],
    ];

    for (const [markdown, html] of stored) {
      expect(markdownToHtml(markdown)).toBe(html);
      expect(roundTrip(html)).toBe(html);
    }
  });

  it('strikes text right after a marked-up or linked URL', () => {
    scenario();

    const stored: [markdown: string, html: string][] = [
      ['**https://a.dev**~old~', '<p><strong>https://a.dev</strong><del>old</del></p>'],
      ['<u>https://a.dev</u>~old~', '<p><u>https://a.dev</u><del>old</del></p>'],
      ['[https://a.dev](/x)~old~', '<p><a href="/x">https://a.dev</a><del>old</del></p>'],
      ['**https://a.dev/~x~/y**', '<p><strong>https://a.dev/~x~/y</strong></p>'],
    ];

    for (const [markdown, html] of stored) {
      expect(markdownToHtml(markdown)).toBe(html);
      expect(roundTrip(html)).toBe(html);
    }
  });

  it('keeps tildes in an image description and in a bare URL literal', () => {
    scenario();

    expect(markdownToHtml('![~x~](foo) ~y~')).toBe('<p><img src="foo" alt="~x~"> <del>y</del></p>');
    expect(markdownToHtml('![~~x~~ **y**](foo)')).toBe('<p><img src="foo" alt="~~x~~ **y**"></p>');
    expect(markdownToHtml('**![a](foo_b_c)**')).toBe('<p><strong><img src="foo_b_c" alt="a"></strong></p>');
    expect(markdownToHtml('[![~x~](foo)](https://a.dev)')).toBe(
      '<p><a href="https://a.dev"><img src="foo" alt="~x~"></a></p>',
    );

    for (const text of ['https://a.dev/~x~/p', 'https://a.dev/b?c=~x~', 'www.a.dev/~x~']) {
      expect(markdownToHtml(text)).toBe(`<p>${text}</p>`);
    }

    expect(markdownToHtml('https://a.dev/~x ~old~')).toBe('<p>https://a.dev/~x <del>old</del></p>');
  });

  it('nests a list item by the column where the text of the item above starts', () => {
    scenario();

    expect(markdownToHtml('- A\n   - B\n    - C')).toBe('<ul><li>A<ul><li>B</li><li>C</li></ul></li></ul>');
    expect(markdownToHtml('- A\n   - B\n     - C')).toBe('<ul><li>A<ul><li>B<ul><li>C</li></ul></li></ul></li></ul>');
  });

  it('keeps the words of two blocks in one list item apart', () => {
    scenario();

    const stored: [html: string, markdown: string][] = [
      ['<ul><li><p>a</p><p>b</p></li></ul>', '- a b'],
      ['<ul>\n<li>\n<p>a</p>\n<p>b</p>\n</li>\n</ul>', '- a b'],
      ['<ul><li><div>a</div><div>b</div></li></ul>', '- a b'],
      ['<ol><li><p>a</p><ul><li><p>b</p></li></ul><p>c</p></li></ol>', '1. a c\n   - b'],
      ['<ul><li>a<ul><li>b</li></ul>c</li></ul>', '- a c\n  - b'],
    ];

    for (const [html, markdown] of stored) expect(htmlToMarkdown(html)).toBe(markdown);
  });

  it('tells a formatting tag from a longer tag name that starts the same', () => {
    scenario();

    const stored: [html: string, markdown: string][] = [
      ['<ul><li>a</li><li><u>x</u> y</li></ul>', '- a\n- <u>x</u> y'],
      ['<ul><li>a<ul><li><u>x</u></li></ul></li></ul>', '- a\n  - <u>x</u>'],
      ['<p>a<br><b>x</b> y</p>', 'a  \n**x** y'],
      ['<blockquote>q <b>x</b></blockquote>', '> q **x**'],
      ['<p><span>a</span> <s>x</s> y</p>', 'a ~~x~~ y'],
      ['<p><img src="https://a.dev/b.png" alt="q"> <i>x</i> y</p>', '![q](https://a.dev/b.png) *x* y'],
    ];

    for (const [html, markdown] of stored) expect(htmlToMarkdown(html)).toBe(markdown);
  });

  it('keeps formatting on both sides of a line break', () => {
    scenario();

    const link = '<a href="https://a.dev" target="_blank" rel="noopener noreferrer">';
    const stored: [html: string, markdown: string, reloaded: string][] = [
      ['<p><strong>a<br>b</strong></p>', '**a**  \n**b**', '<p><strong>a</strong><br><strong>b</strong></p>'],
      ['<p><em>a<br>b</em> c</p>', '*a*  \n*b* c', '<p><em>a</em><br><em>b</em> c</p>'],
      ['<p><code>a<br>b</code></p>', '`a`  \n`b`', '<p><code>a</code><br><code>b</code></p>'],
      ['<p><u>a<br>b</u></p>', '<u>a</u>  \n<u>b</u>', '<p><u>a</u><br><u>b</u></p>'],
      [
        '<p><a href="https://a.dev">a<br>b</a></p>',
        '[a](https://a.dev)  \n[b](https://a.dev)',
        '<p><a href="https://a.dev">a</a><br><a href="https://a.dev">b</a></p>',
      ],
      [`<p>${link}a<br>b</a></p>`, `${link}a</a>  \n${link}b</a>`, `<p>${link}a</a><br>${link}b</a></p>`],
      ['<p><strong>a<br></strong>b</p>', '**a**  \nb', '<p><strong>a</strong><br>b</p>'],
      ['<h2><strong>a<br>b</strong></h2>', '## **a b**', '<h2><strong>a b</strong></h2>'],
      ['<ul><li><u>a<br>b</u></li></ul>', '- <u>a b</u>', '<ul><li><u>a b</u></li></ul>'],
    ];

    for (const [html, markdown, reloaded] of stored) {
      expect(htmlToMarkdown(html)).toBe(markdown);
      expect(markdownToHtml(markdown)).toBe(reloaded);
      expect(htmlToMarkdown(reloaded)).toBe(markdown);
    }
  });

  it('keeps HTML and blank lines written as code', () => {
    scenario();

    for (const html of [
      '<pre><code>&lt;b&gt;x&lt;/b&gt;\n\n\n&lt;p&gt;y&lt;/p&gt; &amp;lt;</code></pre>',
      '<p>use <code>&lt;b&gt;x&lt;/b&gt;</code> and <code>&amp;lt;</code></p>',
      '<ul><li><code>&lt;ul&gt;</code></li></ul>',
    ]) {
      expect(roundTrip(html)).toBe(html);
    }

    expect(htmlToMarkdown('<p><code>a<strong>b</strong></code></p>')).toBe('`ab`');
  });

  it('ends a formatted single character at its own marker', () => {
    scenario();

    const cases: [markdown: string, html: string][] = [
      ['**1** goal, **2** goals', '<p><strong>1</strong> goal, <strong>2</strong> goals</p>'],
      ['*a* b *c*', '<p><em>a</em> b <em>c</em></p>'],
      ['__a__ b __c__', '<p><strong>a</strong> b <strong>c</strong></p>'],
      ['_a_ b _c_', '<p><em>a</em> b <em>c</em></p>'],
      ['~~a~~ b ~~c~~', '<p><del>a</del> b <del>c</del></p>'],
      ['***a*** b ***c***', '<p><strong><em>a</em></strong> b <strong><em>c</em></strong></p>'],
    ];

    for (const [markdown, html] of cases) {
      expect(markdownToHtml(markdown)).toBe(html);
      if (!markdown.includes('_')) expect(htmlToMarkdown(html)).toBe(markdown);
    }
  });

  it('keeps bold italic text apart from text that is only bold or only italic', () => {
    scenario();

    const cases: [html: string, markdown: string][] = [
      ['<strong><em>aa</em> bb</strong> x <strong><em>cc</em></strong>', '***aa* bb** x ***cc***'],
      ['<em><strong>aa</strong> bb</em> x <em><strong>cc</strong></em>', '***aa** bb* x ***cc***'],
      ['<strong><em>aa</em> x <em>cc</em></strong>', '***aa* x *cc***'],
    ];

    for (const [html, markdown] of cases) expect(htmlToMarkdown(`<p>${html}</p>`)).toBe(markdown);

    expect(markdownToHtml('***aa* bb** x ***cc***')).toBe(
      '<p><strong><em>aa</em> bb</strong> x <strong><em>cc</em></strong></p>',
    );
    expect(markdownToHtml('***aa** bb* x ***cc***')).toBe(
      '<p><em><strong>aa</strong> bb</em> x <strong><em>cc</em></strong></p>',
    );
    expect(markdownToHtml('***2 * 3 *b* c***')).toBe('<p><strong><em>2 * 3 <em>b</em> c</em></strong></p>');
  });

  it('keeps a literal star inside bold italic text', () => {
    scenario();

    expect(markdownToHtml('***Priority: 5* (estimated)***')).toBe(
      '<p><strong><em>Priority: 5* (estimated)</em></strong></p>',
    );
    expect(markdownToHtml('***5*x*** and *y*')).toBe('<p><strong><em>5*x</em></strong> and <em>y</em></p>');
  });

  it('reads long runs of backticks in time that grows with the length, not with its square', () => {
    scenario();

    const growingRuns = (length: number) => {
      let text = '';

      for (let run = 1; text.length < length; run++) text += `${'`'.repeat(run)}a `;

      return text;
    };

    const shapes: ((length: number) => string)[] = [
      (length) => '`'.repeat(length),
      (length) => `a ${'`'.repeat(length)} a`,
      (length) => '````a '.repeat(length / 6),
      growingRuns,
    ];

    const fastestRun = (markdown: string) => {
      const durations = Array.from({ length: 5 }, () => {
        const start = performance.now();
        markdownToHtml(markdown);

        return performance.now() - start;
      });

      return Math.min(...durations);
    };

    for (const shape of shapes) {
      const short = fastestRun(shape(4_000));
      const long = fastestRun(shape(64_000));

      expect(long).toBeLessThan(Math.max(short, 0.5) * 80);
    }
  });

  it('writes only inline tags that Markdown can hold', () => {
    scenario();

    const link = '<a href="https://a.dev" target="_blank" rel="noopener noreferrer">';
    const cases: [html: string, markdown: string][] = [
      ['<u><span style="color: red">x</span> <font>y</font></u>', '<u>x y</u>'],
      ['<a href="https://a.dev" target="_blank"><span>x</span></a>', `${link}x</a>`],
      ['<strong>a <b>b</b> c</strong>', '**a b c**'],
      ['<em>a</em><i>b</i>', '*ab*'],
      ['<u>a <u>b</u> c</u>', '<u>a b c</u>'],
      ['<em><del> x </del><br></em>y', '*~~x~~*  \ny'],
      ['a<em><strong> x </strong></em>b', 'a ***x*** b'],
      ['a<em> <del> </del></em>b', 'a  b'],
    ];

    for (const [html, markdown] of cases) expect(htmlToMarkdown(`<p>${html}</p>`)).toBe(markdown);
  });

  it('keeps a backtick inside code', () => {
    scenario();

    const cases: [html: string, markdown: string][] = [
      ['<p>x <code>a`b</code> y</p>', 'x `` a`b `` y'],
      ['<p><code>`b`</code></p>', '`` `b` ``'],
      ['<p><code> a` </code></p>', '``  a`  ``'],
      ['<p>`<code>a`b</code>`</p>', '\\``` a`b ``\\`'],
      ['<ul><li><code>a`b</code></li></ul>', '- `` a`b ``'],
      ['<p><code>a``b</code></p>\n<pre><code>c\nd</code></pre>', '``` a``b ```\n\n```\nc\nd\n```'],
    ];

    for (const [html, markdown] of cases) {
      expect(htmlToMarkdown(html)).toBe(markdown);
      expect(markdownToHtml(markdown)).toBe(html);
    }

    expect(htmlToMarkdown('<p><code>a</code><code>`b</code></p>')).toBe('`` a`b ``');
    expect(markdownToHtml('`a``b`')).toBe('<p><code>a</code><code>b</code></p>');
  });

  it('reads lists stored with two spaces per level as before', () => {
    scenario();

    const stored: [markdown: string, html: string][] = [
      [
        '1. a\n  - b\n    1. c\n    2. d\n  - e\n2. f',
        '<ol><li>a<ul><li>b<ol><li>c</li><li>d</li></ol></li><li>e</li></ul></li><li>f</li></ol>',
      ],
      [
        '10. a\n  1. b\n    - c\n11. d',
        '<ol start="10"><li>a<ol><li>b<ul><li>c</li></ul></li></ol></li><li>d</li></ol>',
      ],
      ['- a\n- \n- b\n-', '<ul><li>a</li><li></li><li>b</li></ul>'],
      ['1. a\n2.', '<ol><li>a</li></ol>'],
    ];

    for (const [markdown, html] of stored) expect(markdownToHtml(markdown)).toBe(html);
  });

  it('stores an empty heading or list item as nothing, never as a literal marker', () => {
    scenario();

    for (const html of ['<h1><br></h1>', '<ul><li><br></li></ul>', '<ol><li><br></li></ol>']) {
      expect(htmlToMarkdown(html)).toBe('');
    }

    expect(htmlToMarkdown('<p>x</p><h2><br></h2>')).toBe('x');
    expect(roundTrip('<p>x</p><h2><br></h2>')).toBe('<p>x</p>');
    expect(htmlToMarkdown('<ol><li>a</li><li><br></li><li>b</li></ol>')).toBe('1. a\n2. b');
    expect(htmlToMarkdown('<ul><li>a<ul><li><br></li></ul></li></ul>')).toBe('- a');
  });

  it('keeps only the block alignments that change the rendering, vendor prefixes included', () => {
    scenario();

    expect(roundTrip('<p style="text-align: -webkit-center;">Hi <b>bold</b></p>')).toBe(
      '<p class="et-rte-align-center">Hi <b>bold</b></p>',
    );
    expect(roundTrip('<h2 style="text-align: justify">J</h2>')).toBe('<h2 class="et-rte-align-justify">J</h2>');

    const dropped: [html: string, stored: string][] = [
      ['<p style="text-align: left;">L <b>b</b></p>', 'L **b**'],
      ['<p style="text-align: start;">S</p>', 'S'],
      ['<p style="text-align: inherit;">I</p>', 'I'],
      ['<p style="text-align: -webkit-match-parent;">M</p>', 'M'],
      ['<p class="et-rte-align-left">old</p>', 'old'],
    ];

    for (const [html, stored] of dropped) expect(htmlToMarkdown(html)).toBe(stored);

    expect(markdownToHtml('<p class="et-rte-align-left">old</p>')).toBe('<p>old</p>');
  });
});

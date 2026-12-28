import { expect, Page, test } from '@playwright/test';
import { openStory, settle } from '../support';

const PLAIN = 'font-weight:400;font-style:normal;text-decoration:none;white-space:pre-wrap';

const span = (style: string, text: string) => `<span style="${PLAIN};${style}">${text}</span>`;

const docsItem = (text: string) =>
  `<li dir="ltr" style="list-style-type:disc;font-size:11pt" aria-level="1"><p dir="ltr" style="line-height:1.38" role="presentation">${span('', text)}</p></li>`;

const DOCS = `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-9a1b2c3d"><h2 dir="ltr">${span('font-weight:700', 'Title')}</h2><p dir="ltr" style="line-height:1.38">${[
  span('', 'plain '),
  span('font-weight:700', 'bold'),
  span('', ' '),
  span('font-style:italic', 'ital'),
  span('', ' '),
  span('text-decoration:underline', 'under'),
  span('', ' '),
  span('text-decoration:line-through', 'strike'),
  span('', ' '),
].join(
  '',
)}<a href="https://example.com/g" style="text-decoration:none">${span('text-decoration:underline', 'link')}</a></p><ul style="margin-top:0">${docsItem('one')}<ul>${docsItem('nested')}<ol>${docsItem('deep')}</ol></ul>${docsItem('two')}</ul></b><br class="Apple-interchange-newline">`;

const wordItem = (options: { marker: string; level: number; text: string }) =>
  `<p class=MsoListParagraphCxSpMiddle style='text-indent:-18.0pt;mso-list:l0 level${options.level} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${options.marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]><span lang=EN-US>${options.text}<o:p></o:p></span></p>`;

const WORD = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset=utf-8><style><!-- @list l0:level1 {mso-level-number-format:bullet;} --></style></head><body lang=EN><!--StartFragment--><p class=MsoNormal><b style='mso-bidi-font-weight:normal'>bold</b> <i>ital</i><o:p></o:p></p>${[
  wordItem({ marker: '·', level: 1, text: 'one' }),
  wordItem({ marker: 'o', level: 2, text: 'nested' }),
  wordItem({ marker: '·', level: 1, text: 'two' }),
  wordItem({ marker: '1.', level: 1, text: 'first' }),
  wordItem({ marker: '2.', level: 1, text: 'second' }),
].join('')}<p class=MsoNormal>end<o:p></o:p></p><!--EndFragment--></body></html>`;

const FORMATS = [
  {
    story: 'html-value',
    docs: '<h2>Title</h2><p>plain <strong>bold</strong> <em>ital</em> <u>under</u> <del>strike</del> <a href="https://example.com/g">link</a></p><ul><li>one<ul><li>nested<ol><li>deep</li></ol></li></ul></li><li>two</li></ul>',
    word: '<p><strong>bold</strong> <em>ital</em></p><ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul><ol><li>first</li><li>second</li></ol><p>end</p>',
  },
  {
    story: 'default',
    docs: '## Title\n\nplain **bold** *ital* <u>under</u> ~~strike~~ [link](https://example.com/g)\n\n- one\n  - nested\n    1. deep\n- two',
    word: '**bold** *ital*\n\n- one\n  - nested\n- two\n\n1. first\n2. second\n\nend',
  },
] as const;

const openEditor = async (page: Page, story: string) => {
  const root = await openStory(page, `components-forms-rich-text-editor--${story}`);

  return { content: root.locator('.et-rte-content'), value: root.locator('pre').last() };
};

const copyForeign = async (page: Page, html: string) => {
  await page.evaluate((data) => {
    const outside = document.body.appendChild(document.createElement('p'));

    outside.textContent = 'outside';
    (document.activeElement as HTMLElement).blur();
    getSelection()?.selectAllChildren(outside);
    document.addEventListener(
      'copy',
      (event) => {
        event.preventDefault();
        event.clipboardData?.setData('text/html', data);
        event.clipboardData?.setData('text/plain', 'foreign');
      },
      { once: true },
    );
  }, html);
  await page.keyboard.press('ControlOrMeta+c');
};

for (const { story, ...expected } of FORMATS) {
  for (const [name, html] of Object.entries({ docs: DOCS, word: WORD })) {
    test(`rich-text-editor / a paste in the form of ${name} keeps marks and lists (${story})`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'pointer-only: keyboard');

      const { content, value } = await openEditor(page, story);

      await content.evaluate((element) => {
        element.focus();
        element.innerHTML = '<p>Start</p>';
        element.dispatchEvent(new InputEvent('input', { bubbles: true }));
      });
      await settle(page, 600);
      await copyForeign(page, html);
      await content.evaluate((element) => {
        element.focus();
        getSelection()?.selectAllChildren(element);
      });
      await page.keyboard.press('ControlOrMeta+v');
      await expect.poll(() => value.textContent()).toBe(expected[name as 'docs' | 'word']);

      await page.keyboard.press('ControlOrMeta+z');
      await expect.poll(() => value.textContent()).toBe(story === 'default' ? 'Start' : '<p>Start</p>');
    });
  }

  test(`rich-text-editor / its own copy gains and loses no mark (${story})`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer-only: keyboard');

    const { content, value } = await openEditor(page, story);
    const copyFrom = async (selector: string, end: number) => {
      await content.evaluate(
        (element, target) => {
          const text = element.querySelector(target.selector)?.firstChild as Text;

          element.focus();
          getSelection()?.setBaseAndExtent(text, 0, text, target.end);
        },
        { selector, end },
      );
      await page.keyboard.press('ControlOrMeta+c');
      await content.evaluate((element) => {
        const last = element.lastElementChild?.firstChild as Text;

        getSelection()?.setPosition(last, last.length);
      });
      await page.keyboard.press('ControlOrMeta+v');
      await settle(page, 600);
    };

    await content.evaluate((element) => {
      element.focus();
      element.innerHTML = '<h2>Heading</h2><p>a <strong>bold</strong> <em>ital</em></p><p>End</p>';
      element.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });

    await copyFrom('h2', 4);
    await expect(value).toContainText(story === 'default' ? /\n## Head$/ : '<p>EndHead</p>');
    await copyFrom('strong', 4);
    await expect(value).toContainText(
      story === 'default' ? /\n## Head\*\*bold\*\*$/ : 'EndHead<strong>bold</strong></p>',
    );
  });
}

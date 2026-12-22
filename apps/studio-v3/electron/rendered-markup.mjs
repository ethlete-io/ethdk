import { JSDOM } from 'jsdom';

const CLOSED_ELEMENT = /<([a-z][\w.]*-[\w.-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*?)\s*\/>/giu;

/** The body of `html` as it renders: a closed component element holds nothing, a container is no element, a bound class counts as set. */
export const renderedOf = (html) => {
  const { document } = new JSDOM(html.replace(CLOSED_ELEMENT, '<$1$2></$1>')).window;
  for (let box; (box = document.body.querySelector('ng-container, ng-template'));)
    box.replaceWith(...(box.content ?? box).childNodes);
  for (const element of document.body.querySelectorAll('*'))
    for (const name of element.getAttributeNames())
      if (name.startsWith('[class.')) element.classList.add(name.slice(7, -1));

  return document;
};

/** @internal */
export const closestRtlScroller = (host: HTMLElement) => {
  for (let el = host.parentElement; el && el !== host.ownerDocument.body; el = el.parentElement) {
    const { overflowX, direction } = getComputedStyle(el);

    if (/^(auto|scroll|hidden)$/.test(overflowX)) return direction === 'rtl' ? el : null;
  }

  return null;
};

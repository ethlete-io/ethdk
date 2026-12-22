type StyleSetter = (element: HTMLElement, style: { containerType: string | null; width: string | null }) => void;

/** Width a board state cell needs to show its preview at its natural size, measured without the preview's size container. */
export const naturalCellWidthOf = (cell: HTMLElement, setStyle: StyleSetter) => {
  const preview = cell.firstElementChild;
  if (!(preview instanceof HTMLElement)) return 0;
  const { width, containerType } = preview.style;
  setStyle(preview, { containerType: 'normal', width: 'max-content' });
  const natural = preview.getBoundingClientRect().width;
  setStyle(preview, { containerType: containerType || null, width: width || null });
  const { paddingLeft, paddingRight } = getComputedStyle(cell);

  return Math.ceil(natural + parseFloat(paddingLeft) + parseFloat(paddingRight));
};

/** Grid columns for one row of state cells: as many as fit at `width`, wrapping to fewer rather than overflowing. */
export const cellColumnsOf = (width: number) => `repeat(auto-fit, minmax(min(100%, max(8rem, ${width}px)), 1fr))`;

/** Grid columns for the cells the canvas draws: one column per state in one row, all as wide as the widest cell. */
export const liveColumnsOf = (count: number, width: number) => `repeat(${count}, max(6rem, ${width}px))`;

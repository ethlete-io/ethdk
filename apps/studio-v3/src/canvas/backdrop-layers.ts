type Layer = { image: string; position: string; size: string; repeat: string };

const isClear = (color: string) => /^rgba\(.*, 0\)$|\/ 0\)$/u.test(color);
const isOpaque = (color: string) => !/^rgba\(|\//u.test(color);

const lengthOf = (value: string, whole: number) =>
  value.endsWith('%') ? (parseFloat(value) / 100) * whole : parseFloat(value);

/** A gradient has no size of its own: whatever does not name one fills the box. */
const sizeOf = (value: string, box: { width: number; height: number }) => {
  const [width = 'auto', height = 'auto'] = value.split(' ');
  const read = (one: string, whole: number) => (/\d/u.test(one) ? lengthOf(one, whole) : whole);

  return { width: read(width, box.width), height: read(height, box.height) };
};

const listOf = (value: string) => {
  const images: string[] = [];
  let depth = 0;
  let start = 0;
  [...value].forEach((sign, index) => {
    if (sign === '(') depth++;
    if (sign === ')') depth--;
    if (sign !== ',' || depth) return;
    images.push(value.slice(start, index).trim());
    start = index + 1;
  });

  return [...images, value.slice(start).trim()];
};

const layersOf = (around: Element, { piece, scale }: { piece: DOMRect; scale: number }): Layer[] => {
  const style = getComputedStyle(around);
  const rect = around.getBoundingClientRect();
  const left = (rect.left - piece.left) / scale + around.clientLeft;
  const top = (rect.top - piece.top) / scale + around.clientTop;
  const box = { width: around.clientWidth, height: around.clientHeight };
  const positions = listOf(style.backgroundPosition);
  const sizes = listOf(style.backgroundSize);
  const repeats = listOf(style.backgroundRepeat);
  const gradients = listOf(style.backgroundImage).flatMap((image, index) => {
    if (!image.includes('gradient(')) return [];
    const size = sizeOf(sizes[index % sizes.length] ?? 'auto', box);
    const [x = '0%', y = '0%'] = (positions[index % positions.length] ?? '').split(' ');
    const atX = left + lengthOf(x, x.endsWith('%') ? box.width - size.width : 0);
    const atY = top + lengthOf(y, y.endsWith('%') ? box.height - size.height : 0);

    return [
      {
        image,
        position: `${atX}px ${atY}px`,
        size: `${size.width}px ${size.height}px`,
        repeat: repeats[index % repeats.length] ?? 'repeat',
      },
    ];
  });
  if (isClear(style.backgroundColor)) return gradients;
  const color = `linear-gradient(${style.backgroundColor}, ${style.backgroundColor})`;

  return [...gradients, { image: color, position: '0px 0px', size: '100% 100%', repeat: 'no-repeat' }];
};

/** The grounds that show through a piece without a full ground of its own, as backgrounds of its box; `around` runs from the inside out. */
export const layersBehind = (piece: HTMLElement, around: readonly Element[]): Keyframe => {
  const own = getComputedStyle(piece);
  if (isOpaque(own.backgroundColor) || own.backgroundImage !== 'none') return {};
  const rect = piece.getBoundingClientRect();
  const scale = rect.width / piece.offsetWidth;
  const layers: Layer[] = [];
  for (const one of around) {
    layers.push(...layersOf(one, { piece: rect, scale }));
    if (isOpaque(getComputedStyle(one).backgroundColor)) break;
  }
  if (!layers.length) return {};

  return {
    backgroundImage: layers.map(({ image }) => image).join(', '),
    backgroundPosition: layers.map(({ position }) => position).join(', '),
    backgroundSize: layers.map(({ size }) => size).join(', '),
    backgroundRepeat: layers.map(({ repeat }) => repeat).join(', '),
    borderRadius: own.borderRadius,
  };
};

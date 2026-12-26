import {
  createCategoryLabelStride,
  createValueLabelFilter,
  estimateCategoryLabelSpacing,
} from './chart-label-thinning';

describe('createCategoryLabelStride', () => {
  it('shows every label when each band has the room', () => {
    expect(createCategoryLabelStride(40, 40)).toBe(1);
    expect(createCategoryLabelStride(60, 40)).toBe(1);
  });

  it('shows every nth label so that shown labels are at least the spacing apart', () => {
    expect(createCategoryLabelStride(20, 40)).toBe(2);
    expect(createCategoryLabelStride(10, 45)).toBe(5);
    expect(createCategoryLabelStride(300 / 31, 40)).toBe(5);
  });

  it('does not round an exact multiple up', () => {
    expect(createCategoryLabelStride(0.1, 1.1)).toBe(11);
  });

  it('shows every label for a zero spacing or before the plot has a width', () => {
    expect(createCategoryLabelStride(5, 0)).toBe(1);
    expect(createCategoryLabelStride(0, 40)).toBe(1);
    expect(createCategoryLabelStride(NaN, 40)).toBe(1);
  });
});

describe('estimateCategoryLabelSpacing', () => {
  it('sizes side-by-side labels by the longest one', () => {
    expect(estimateCategoryLabelSpacing(['Jan', 'February'], { direction: 'horizontal' })).toBe(8 * 7 + 12);
  });

  it('keeps a floor for short labels and a ceiling for long ones', () => {
    expect(estimateCategoryLabelSpacing(['1', '2'], { direction: 'horizontal' })).toBe(24);
    expect(estimateCategoryLabelSpacing(['United Athletic Football Club'], { direction: 'horizontal' })).toBe(96);
    expect(estimateCategoryLabelSpacing([], { direction: 'horizontal' })).toBe(24);
  });

  it('grows with the font size', () => {
    expect(estimateCategoryLabelSpacing(['Jan', 'February'], { direction: 'horizontal', scale: 2 })).toBe(
      2 * (8 * 7 + 12),
    );
  });

  it('spaces stacked labels by one line, whatever their length', () => {
    expect(estimateCategoryLabelSpacing(['United Athletic Football Club'], { direction: 'vertical' })).toBe(20);
  });
});

describe('createValueLabelFilter', () => {
  const shownOf = (options: Parameters<typeof createValueLabelFilter>[0]) => {
    const isShown = createValueLabelFilter(options);

    return options.texts.filter((_, index) => isShown(index));
  };

  it('leaves room for the last label that is moved in from the edge of the chart', () => {
    const texts = ['$0', '$100,000.00', '$200,000.00', '$300,000.00', '$400,000.00'];

    expect(shownOf({ texts, step: 90, zeroIndex: 0 })).toEqual(['$0', '$200,000.00', '$400,000.00']);
    expect(shownOf({ texts, step: 110, zeroIndex: 0 })).toEqual(texts);
  });

  it('drops an end label that would be moved over the zero label in a narrow plot', () => {
    expect(shownOf({ texts: ['€ 000,000.00', '€ 100,000.00'], step: 100, zeroIndex: 0 })).toEqual(['€ 000,000.00']);
    expect(shownOf({ texts: ['-€ 100,000.00', '€ 0.00'], step: 60, zeroIndex: 1 })).toEqual(['€ 0.00']);
    expect(shownOf({ texts: ['-$200.00', '$0.00', '$200.00'], step: 42, zeroIndex: 1 })).toEqual(['$0.00', '$200.00']);
  });

  it('shows fewer labels when the font is larger', () => {
    const texts = ['0', '500', '1,000', '1,500', '2,000'];

    expect(shownOf({ texts, step: 45, zeroIndex: 0 })).toEqual(texts);
    expect(shownOf({ texts, step: 45, zeroIndex: 0, scale: 2 })).toEqual(['0', '1,000', '2,000']);
  });
});

import { Component, computed, signal, Type } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import '../../../test-helpers';
import { TEST_COLOR_THEMES } from '../../testing/color-themes';
import { mountSelectionList, SelectionListDriver } from '../testing/selection-list-driver';
import { SelectionListCompareWith } from './headless';
import {
  CHECKBOX_GROUP_IMPORTS,
  RADIO_GROUP_IMPORTS,
  SEGMENTED_BUTTON_IMPORTS,
  SELECTION_LIST_IMPORTS,
} from './selection-list.imports';

type Layout = { id: string; revision: number };

const PAGE_SIZE = 3;
const layout = (id: string, revision = 1): Layout => ({ id, revision });
const byId: SelectionListCompareWith<Layout> = (a, b) => a.id === b.id;

@Component({
  template: `
    <div
      [(value)]="value"
      [(mixed)]="mixed"
      [multiple]="multiple()"
      [keepUnrenderedValues]="keep()"
      [compareWith]="compareWith()"
      etSelectionList
    >
      <div etSelectionListControl>All</div>
      @for (option of options(); track option) {
        <div [value]="option" [disabled]="option === disabledOption()" etSelectionOption>{{ option }}</div>
      }
    </div>
  `,
  imports: [SELECTION_LIST_IMPORTS],
})
class PagedListHost {
  value = signal<unknown>(null);
  mixed = signal(false);
  multiple = signal(false);
  keep = signal(true);
  compareWith = signal<SelectionListCompareWith<never>>((a, b) => a === b);
  disabledOption = signal<string | null>(null);
  page = signal(1);
  options = computed(() =>
    ['a', 'b', 'c', 'd', 'e', 'f'].slice((this.page() - 1) * PAGE_SIZE, this.page() * PAGE_SIZE),
  );
}

@Component({
  template: `
    <et-radio-group [formField]="demoForm.layout" [compareWith]="byId" keepUnrenderedValues aria-label="Layout">
      @for (option of options(); track option.id) {
        <et-radio [value]="option">{{ option.id }}</et-radio>
      }
    </et-radio-group>
  `,
  imports: [FormField, RADIO_GROUP_IMPORTS],
})
class PagedRadioGroupHost {
  byId = byId;
  options = signal([layout('a'), layout('b')]);
  model = signal<{ layout: Layout | null }>({ layout: null });
  demoForm = form(this.model);
}

@Component({
  template: `
    <et-checkbox-group [formField]="demoForm.layouts" [compareWith]="byId" keepUnrenderedValues aria-label="Layouts">
      @for (option of options(); track option.id) {
        <et-checkbox-option [value]="option">{{ option.id }}</et-checkbox-option>
      }
    </et-checkbox-group>
  `,
  imports: [FormField, CHECKBOX_GROUP_IMPORTS],
})
class PagedCheckboxGroupHost {
  byId = byId;
  options = signal([layout('a'), layout('b')]);
  model = signal<{ layouts: Layout[] }>({ layouts: [] });
  demoForm = form(this.model);
}

@Component({
  template: `
    <et-segmented-button-group
      [formField]="demoForm.layout"
      [compareWith]="byId"
      keepUnrenderedValues
      aria-label="View"
    >
      @for (option of options(); track option.id) {
        <et-segmented-button [value]="option">{{ option.id }}</et-segmented-button>
      }
    </et-segmented-button-group>
  `,
  imports: [FormField, SEGMENTED_BUTTON_IMPORTS],
})
class PagedSegmentedButtonGroupHost {
  byId = byId;
  options = signal([layout('a'), layout('b')]);
  model = signal<{ layout: Layout | null }>({ layout: null });
  demoForm = form(this.model);
}

const settleDriver = async (driver: { detectChanges: () => void }) => {
  driver.detectChanges();
  await Promise.resolve();
  driver.detectChanges();
};

describe('SelectionListDirective keepUnrenderedValues', () => {
  let driver: SelectionListDriver<PagedListHost>;

  const goToPage = async (page: number) => {
    driver.host.page.set(page);
    await settleDriver(driver);
  };

  const checked = () => driver.optionAttrs('aria-checked').map((state) => state === 'true');

  beforeEach(() => {
    driver = mountSelectionList(PagedListHost);
  });

  it('drops the value of a removed option by default', async () => {
    driver.host.keep.set(false);
    driver.detectChanges();
    driver.selectOption(0);
    await goToPage(2);

    expect(driver.host.value()).toBeNull();
  });

  describe('single', () => {
    it('keeps the value on another page and checks it again on the way back', async () => {
      driver.selectOption(0);
      await goToPage(2);

      expect(driver.host.value()).toBe('a');
      expect(checked()).toEqual([false, false, false]);
      expect(driver.optionAttrs('tabindex')).toEqual(['0', '-1', '-1']);

      await goToPage(1);

      expect(checked()).toEqual([true, false, false]);
    });

    it('replaces a kept value with a pick on another page', async () => {
      driver.selectOption(0);
      await goToPage(2);
      driver.selectOption(1);
      await goToPage(1);

      expect(driver.host.value()).toBe('e');
      expect(checked()).toEqual([false, false, false]);
    });

    it('stays empty after a reset on another page', async () => {
      driver.selectOption(0);
      await goToPage(2);
      driver.host.value.set(null);
      await goToPage(1);

      expect(driver.host.value()).toBeNull();
      expect(checked()).toEqual([false, false, false]);
    });
  });

  describe('multiple', () => {
    beforeEach(() => {
      driver.host.multiple.set(true);
      driver.detectChanges();
    });

    it('collects picks across pages', async () => {
      driver.selectOption(0);
      await goToPage(2);
      driver.selectOption(1);

      expect(driver.host.value()).toEqual(['a', 'e']);
      expect(checked()).toEqual([false, true, false]);

      await goToPage(1);

      expect(driver.host.value()).toEqual(['a', 'e']);
      expect(checked()).toEqual([true, false, false]);
    });

    it('drops only the kept value that is deselected after coming back', async () => {
      driver.selectOption(0);
      driver.selectOption(1);
      await goToPage(2);
      driver.selectOption(0);
      await goToPage(1);
      driver.selectOption(0);

      expect(driver.host.value()).toEqual(['b', 'd']);
      expect(checked()).toEqual([false, true, false]);
    });

    it('keeps a value from outside whose option was never rendered', () => {
      driver.host.value.set(['f', 'unknown']);
      driver.detectChanges();
      driver.selectOption(1);

      expect(driver.host.value()).toEqual(['f', 'unknown', 'b']);

      driver.selectOption(1);

      expect(driver.host.value()).toEqual(['f', 'unknown']);
    });

    it('does not bring kept values back after a reset on another page', async () => {
      driver.selectOption(0);
      await goToPage(2);
      driver.host.value.set([]);
      driver.detectChanges();
      driver.selectOption(0);
      await goToPage(1);

      expect(driver.host.value()).toEqual(['d']);
      expect(checked()).toEqual([false, false, false]);
    });

    it('selects and clears only the rendered options with select all', async () => {
      driver.selectOption(1);
      await goToPage(2);

      expect(driver.controlAttr('aria-checked')).toBe('false');

      driver.toggleControl();

      expect(driver.host.value()).toEqual(['b', 'd', 'e', 'f']);
      expect(driver.controlAttr('aria-checked')).toBe('true');

      driver.toggleControl();

      expect(driver.host.value()).toEqual(['b']);
    });

    it('leaves a checked disabled option alone with select all', () => {
      driver.host.disabledOption.set('a');
      driver.host.value.set(['a', 'f']);
      driver.detectChanges();
      driver.toggleControl();

      expect(driver.host.value()).toEqual(['a', 'f', 'b', 'c']);

      driver.toggleControl();

      expect(driver.host.value()).toEqual(['a', 'f']);
    });

    it('replaces the whole hidden value with the first pick while mixed', () => {
      driver.host.value.set(['a', 'f']);
      driver.host.mixed.set(true);
      driver.detectChanges();
      driver.selectOption(1);

      expect(driver.host.value()).toEqual(['b']);
      expect(driver.host.mixed()).toBe(false);
    });

    it('matches kept values with compareWith', async () => {
      driver.host.compareWith.set((a: string, b: string) => a.toLowerCase() === b.toLowerCase());
      driver.host.value.set(['A', 'E']);
      await goToPage(2);

      expect(checked()).toEqual([false, true, false]);

      driver.selectOption(1);

      expect(driver.host.value()).toEqual(['A']);
    });
  });
});

describe('selection-list groups keepUnrenderedValues', () => {
  const mountGroup = <T>(host: Type<T>, listSelector: string, optionSelector: string) =>
    mountSelectionList(host, { listSelector, optionSelector }, [provideColorThemesWithTailwind4(TEST_COLOR_THEMES)]);

  it('keeps the form value of a radio group', async () => {
    const driver = mountGroup(PagedRadioGroupHost, 'et-radio-group', '[role="radio"]');

    driver.selectOption(0);
    driver.host.options.set([layout('c'), layout('d')]);
    await settleDriver(driver);

    expect(driver.host.model()).toEqual({ layout: layout('a') });

    driver.host.options.set([layout('a', 2), layout('b', 2)]);
    await settleDriver(driver);

    expect(driver.optionAttrs('aria-checked')).toEqual(['true', 'false']);
  });

  it('keeps the form value of a checkbox group', async () => {
    const driver = mountGroup(PagedCheckboxGroupHost, 'et-checkbox-group', '[role="checkbox"]');

    driver.selectOption(0);
    driver.host.options.set([layout('c'), layout('d')]);
    await settleDriver(driver);
    driver.selectOption(1);

    expect(driver.host.model().layouts.map((picked) => picked.id)).toEqual(['a', 'd']);

    driver.host.options.set([layout('a', 2), layout('b', 2)]);
    await settleDriver(driver);

    expect(driver.optionAttrs('aria-checked')).toEqual(['true', 'false']);

    driver.selectOption(0);

    expect(driver.host.model().layouts.map((picked) => picked.id)).toEqual(['d']);
  });

  it('keeps the form value of a segmented button group', async () => {
    const driver = mountGroup(PagedSegmentedButtonGroupHost, 'et-segmented-button-group', '[role="radio"]');

    driver.selectOption(0);
    driver.host.options.set([layout('c'), layout('d')]);
    await settleDriver(driver);

    expect(driver.host.model()).toEqual({ layout: layout('a') });
  });
});

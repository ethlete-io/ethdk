import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Component, ErrorHandler, Input, input, provideZonelessChangeDetection } from '@angular/core';
import { renderApplication } from '@angular/platform-server';
import { bootstrapApplication } from '@angular/platform-browser';
import { bindSwitchValues, componentTypesOf, switchValueProviders } from './hosted-switches.ts';
import { drivenHostValuesOf, hostStartValuesOf, loadHostSamples, shownHostStateOf } from './hosted-samples.mts';

class Logo {}
Component({ selector: 'et-logo', template: '<i>logo</i>' })(Logo);

class HeaderPiece {}
Component({ selector: 'et-header-piece', imports: [Logo], template: '<header><et-logo /></header>' })(HeaderPiece);

class HomeRoot {
  public titles = input.required<string[]>();
  public count = () => this.titles().length;
}
Input({ alias: 'titles', required: true, isSignal: true } as Input)(HomeRoot.prototype, 'titles');
Component({
  selector: 'et-home-root',
  imports: [HeaderPiece],
  template: '<et-header-piece /><u>{{ count() }}</u>',
})(HomeRoot);

const firstValues = (samples: Record<string, unknown[]>) =>
  Object.fromEntries(Object.entries(samples).flatMap(([key, values]) => (values.length ? [[key, values[0]]] : [])));

const render = async (values: Record<string, unknown>, hostValues: Record<string, unknown>) => {
  class Cell {}
  Component({
    selector: 'et-cell',
    imports: [HomeRoot],
    providers: switchValueProviders(values, hostValues),
    template: '<et-home-root />',
  })(Cell);
  bindSwitchValues(componentTypesOf({ default: HeaderPiece }), HomeRoot);

  const errors: unknown[] = [];
  const html = await renderApplication(
    (context) =>
      bootstrapApplication(
        Cell,
        {
          providers: [
            provideZonelessChangeDetection(),
            { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
          ],
        },
        context,
      ),
    { document: '<et-cell></et-cell>' },
  );

  assert.deepEqual(errors, [], 'Angular reported errors while rendering the hosted preview');

  return html;
};

const hostSamples = { titles: [['a', 'b', 'c']] };

const sampleFiles: Record<string, Record<string, unknown[]>> = {
  '/pages-header/a/direction.component.ts': {},
  '/pages-home/b/direction.component.ts': hostSamples,
};
const loadSamples = (entry: string) => Promise.resolve(sampleFiles[entry] ?? {});

test('pages/header renders with the required titles supplied by its host samples', async () => {
  const { samples, hostSamples: host } = await loadHostSamples(
    loadSamples,
    '/pages-header/a/direction.component.ts',
    '/pages-home/b/direction.component.ts',
  );
  const html = await render(firstValues(samples), hostStartValuesOf(host));

  assert.deepEqual(samples, {});
  assert.match(html, /<header><et-logo[^>]*><i>logo<\/i><\/et-logo><\/header>/u);
  assert.match(html, /<u>3<\/u>/u);
});

test('the host samples keep an input the part declares itself, which was the hoerbar-7 sub-sketch failure', async () => {
  const { hostSamples: host } = await loadHostSamples(
    (entry) => Promise.resolve(entry.includes('header') ? { titles: ['own'] } : hostSamples),
    '/pages-header/a/direction.component.ts',
    '/pages-home/b/direction.component.ts',
  );

  assert.deepEqual(host, hostSamples);
});

test('a part sample of an input the host root has too does not reach the host root', async () => {
  const html = await render({ titles: 'own' }, hostStartValuesOf(hostSamples));

  assert.match(html, /<u>3<\/u>/u);
});

type Order = { id: string };

class OrderCard {
  public order = input.required<Order>();
}
Input({ alias: 'order', required: true, isSignal: true } as Input)(OrderCard.prototype, 'order');
Component({ selector: 'et-order-card', template: '<b>{{ order().id }}</b>' })(OrderCard);

class OrderList {
  public orders = input.required<Order[]>();
}
Input({ alias: 'orders', required: true, isSignal: true } as Input)(OrderList.prototype, 'orders');
Component({
  selector: 'et-order-list',
  imports: [OrderCard],
  template: '@for (order of orders(); track order.id) {<et-order-card [order]="order" />}',
})(OrderList);

const renderList = async (values: Record<string, unknown>, hostValues: Record<string, unknown> = {}) => {
  class Cell {}
  Component({
    selector: 'et-cell',
    imports: [OrderList],
    providers: switchValueProviders(values, hostValues),
    template: '<et-order-list />',
  })(Cell);
  bindSwitchValues(componentTypesOf({ default: OrderCard }), OrderList);

  return renderApplication(
    (context) => bootstrapApplication(Cell, { providers: [provideZonelessChangeDetection()] }, context),
    { document: '<et-cell></et-cell>' },
  );
};

test('a change of a card previewed in its user list fills the required orders of the list from its samples', async () => {
  const orders = [{ id: 'A-1041' }, { id: 'A-1042' }];
  const values = hostStartValuesOf({ orders: [orders] });

  assert.deepEqual(values, { orders });
  assert.match(await renderList({}, values), /<b>A-1041<\/b>.*<b>A-1042<\/b>/su);
});

test('a host without samples starts with no values', () => {
  assert.deepEqual(hostStartValuesOf({}), {});
});

const pageSwitches = { filter: ['alle', 'offen'], dialog: ['zu', 'offen'], fehler: ['aus', 'an'] } as const;

test("a sub-part's own switch drives its page's switch of the same name at the same place", () => {
  const own = { fehler: [false, true], size: ['sm', 'lg'] } as const;

  assert.deepEqual(drivenHostValuesOf({ own, host: pageSwitches }, { fehler: true, size: 'lg' }), { fehler: 'an' });
  assert.deepEqual(drivenHostValuesOf({ own, host: pageSwitches }, { fehler: false }), { fehler: 'aus' });
  assert.deepEqual(drivenHostValuesOf({ own: { fehler: [1, 2, 3] }, host: pageSwitches }, { fehler: 2 }), {});
  assert.deepEqual(drivenHostValuesOf({ own, host: null }, { fehler: true }), {});
});

test('a page starts in the first state that shows the sub-part, over the switches the part does not drive', () => {
  const tried: Record<string, unknown>[] = [];
  const shows = (state: Record<string, unknown>) => {
    tried.push(state);

    return state['dialog'] === 'offen';
  };

  assert.deepEqual(shownHostStateOf({ own: { fehler: [false, true] }, host: pageSwitches }, shows), {
    filter: 'alle',
    dialog: 'offen',
  });
  assert.deepEqual(tried[0], {}, "the page's own start is tried first");
  assert.ok(tried.every((state) => !('fehler' in state)));
});

test('a page that shows the sub-part at its start, or in no state, keeps its start', () => {
  assert.deepEqual(
    shownHostStateOf({ own: null, host: pageSwitches }, () => true),
    {},
  );
  assert.deepEqual(
    shownHostStateOf({ own: null, host: pageSwitches }, () => false),
    {},
  );
  assert.deepEqual(
    shownHostStateOf({ own: null, host: null }, () => false),
    {},
  );
});

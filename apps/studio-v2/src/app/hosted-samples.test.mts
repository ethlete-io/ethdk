import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Component, Input, input, provideZonelessChangeDetection } from '@angular/core';
import { renderApplication } from '@angular/platform-server';
import { bootstrapApplication } from '@angular/platform-browser';
import { bindSwitchValues, componentTypesOf, switchValueProviders } from './hosted-switches.ts';
import { hostStartValuesOf, loadHostSamples } from './hosted-samples.mts';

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

const render = async (values: Record<string, unknown>, hostValues: Record<string, unknown> = {}) => {
  class Cell {}
  Component({
    selector: 'et-cell',
    imports: [HomeRoot],
    providers: switchValueProviders(values, hostValues),
    template: '<et-home-root />',
  })(Cell);
  bindSwitchValues(componentTypesOf({ default: HeaderPiece }), HomeRoot);

  return renderApplication(
    (context) => bootstrapApplication(Cell, { providers: [provideZonelessChangeDetection()] }, context),
    { document: '<et-cell></et-cell>' },
  );
};

const hostSamples = { titles: [['a', 'b', 'c']] };

const sampleFiles: Record<string, Record<string, unknown[]>> = {
  '/pages-header/a/direction.component.ts': {},
  '/pages-home/b/direction.component.ts': hostSamples,
};
const loadSamples = (entry: string) => Promise.resolve(sampleFiles[entry] ?? {});

test('a part without the host input renders in its host once the host samples fill the required input', async () => {
  const { samples, hostSamples: host } = await loadHostSamples(
    loadSamples,
    '/pages-header/a/direction.component.ts',
    '/pages-home/b/direction.component.ts',
  );
  const html = await render(firstValues(samples), hostStartValuesOf(host));

  assert.match(html, /<header><et-logo[^>]*><i>logo<\/i><\/et-logo><\/header>/u);
  assert.match(html, /<u>3<\/u>/u);
});

test('without the host samples the required host input stays empty, which was the pages/header failure', async () => {
  const partOnly = await loadSamples('/pages-header/a/direction.component.ts');

  assert.doesNotMatch(await render(firstValues(partOnly)), /<u>3<\/u>/u);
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

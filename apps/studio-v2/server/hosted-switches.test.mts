import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Component, Input, input, provideZonelessChangeDetection } from '@angular/core';
import { renderApplication } from '@angular/platform-server';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  bindSwitchValues,
  componentTypesOf,
  switchBindingTypesOf,
  switchValueProviders,
} from '../src/app/hosted-switches.ts';

class Badge {
  public size = input('md');
  public tone = 'light';
}
Input({ alias: 'size', required: false, isSignal: true } as Input)(Badge.prototype, 'size');
Input()(Badge.prototype, 'tone');
Component({
  selector: 'et-badge',
  template: '<i [attr.data-size]="size()" [attr.data-tone]="tone"></i>',
})(Badge);

class User {}
Component({
  selector: 'et-user',
  imports: [Badge],
  template: `<et-badge [size]="'lg'" [tone]="'dark'" />`,
})(User);

class SwitchedCell {}
Component({
  selector: 'et-switched-cell',
  imports: [User],
  providers: switchValueProviders({ size: 'sm' }),
  template: '<et-user />',
})(SwitchedCell);

class App {}
Component({
  selector: 'et-app',
  imports: [User, SwitchedCell],
  template: '<et-switched-cell /><et-user />',
})(App);

test("a switch value overrides a user's bound input through Angular's component factory and setInput", async () => {
  bindSwitchValues([Badge]);

  const html = await renderApplication(
    (context) => bootstrapApplication(App, { providers: [provideZonelessChangeDetection()] }, context),
    { document: '<et-app></et-app>' },
  );
  const badges = [...html.matchAll(/<i data-size="(\w+)" data-tone="(\w+)">/gu)].map(([, size, tone]) => [size, tone]);

  assert.deepEqual(badges, [
    ['sm', 'dark'],
    ['lg', 'dark'],
  ]);
});

class HeroPiece {
  public titles = input.required<string[]>();
}
Input({ alias: 'titles', required: true, isSignal: true } as Input)(HeroPiece.prototype, 'titles');
Component({ selector: 'et-hero-piece', template: '<b>{{ titles().join(",") }}</b>' })(HeroPiece);

class HostRoot {
  public titles = input.required<string[]>();
  public heroTitles = () => this.titles().slice(0, 2);
}
Input({ alias: 'titles', required: true, isSignal: true } as Input)(HostRoot.prototype, 'titles');
Component({
  selector: 'et-host-root',
  imports: [HeroPiece],
  template: '<et-hero-piece [titles]="heroTitles()" />',
})(HostRoot);

class HostedCell {}
Component({
  selector: 'et-hosted-cell',
  imports: [HostRoot],
  providers: switchValueProviders({ titles: ['a', 'b', 'c'] }),
  template: '<et-host-root />',
})(HostedCell);

test('a hosted direction fills the required input of the host root from the switch values', async () => {
  const own = { default: HeroPiece };
  const host = { default: HostRoot, ɵhostedChild: own };

  bindSwitchValues(switchBindingTypesOf(componentTypesOf(own), host.default));

  const html = await renderApplication(
    (context) => bootstrapApplication(HostedCell, { providers: [provideZonelessChangeDetection()] }, context),
    { document: '<et-hosted-cell></et-hosted-cell>' },
  );

  assert.match(html, /<b>a,b,c<\/b>/u);
});

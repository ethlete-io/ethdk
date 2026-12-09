import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Component, Input, input, provideZonelessChangeDetection } from '@angular/core';
import { renderApplication } from '@angular/platform-server';
import { bootstrapApplication } from '@angular/platform-browser';
import { bindSwitchValues, switchValueProviders } from '../src/app/hosted-switches.ts';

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

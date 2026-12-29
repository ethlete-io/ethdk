// @ts-check
'use strict';

const { Linter, RuleTester } = require('eslint');
const rule = require('./no-angular-router-api');

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: 'module' },
});

tester.run('no-angular-router-api', rule, {
  valid: [
    { code: `const router = inject(Router); const s = router.snapshot;` },
    {
      code: `import { inject } from 'some-other-lib';
import { ActivatedRoute } from './route';
inject(ActivatedRoute);`,
    },
    { code: `export * from '@angular/router';` },
    // @ethlete/core utilities — fine
    { code: `import { injectQueryParam } from '@ethlete/core';` },
    { code: `const route = injectRoute();` },
    { code: `const param = injectQueryParam('page');` },
    { code: `const url = injectUrl();` },
    // inject(Router) itself is allowed — needed for navigation
    { code: `const router = inject(Router);` },
    { code: `const router = inject(Router); router.navigate(['/home']);` },
    { code: `const router = inject(Router); router.navigateByUrl('/home');` },
    { code: `const router = inject(Router); router.createUrlTree(['/path']);` },
    // Other @angular/router imports that are still valid
    { code: `import { RouterLink } from '@angular/router';` },
    { code: `import { RouterOutlet, Routes } from '@angular/router';` },
    // inject with other tokens
    { code: `inject(MyService);` },
    // Accessing state props on a non-router variable — not flagged
    { code: `const x = someService.url;` },
    { code: `const x = someService.events;` },
    {
      code: `class A { router = inject(Router); }
class B { router = inject(MyThing); read() { return this.router.events; } }`,
    },
    { code: `const router = inject(Router); const read = (router) => router.events;` },
    { code: `const router = inject(Router); function read() { const router = other(); return router.url; }` },
    { code: `class A { router = inject(Router); read() { return function () { return this.router.url; }; } }` },
  ],
  invalid: [
    {
      code: `import { inject as ngInject } from '@angular/core';
const router = ngInject(Router);
router.url;`,
      errors: [{ messageId: 'noRouterStateProp' }],
    },
    {
      code: `export { ActivatedRoute } from '@angular/router';`,
      errors: [{ messageId: 'noActivatedRoute' }],
    },
    // ── ActivatedRoute import ────────────────────────────────────────────────
    {
      code: `import { ActivatedRoute } from '@angular/router';`,
      errors: [{ messageId: 'noActivatedRoute' }],
    },
    {
      code: `import { ActivatedRoute, Router } from '@angular/router';`,
      errors: [{ messageId: 'noActivatedRoute' }],
    },
    // ── inject(ActivatedRoute) ───────────────────────────────────────────────
    {
      code: `const route = inject(ActivatedRoute);`,
      errors: [{ messageId: 'noActivatedRoute' }],
    },
    // ── router.{stateProp} access ────────────────────────────────────────────
    {
      code: `class A { read() { return this.router.url; } router = inject(Router); }`,
      errors: [{ messageId: 'noRouterStateProp' }],
    },
    {
      code: `class A { router = inject(Router); read = () => () => this.router.events; }`,
      errors: [{ messageId: 'noRouterStateProp' }],
    },
    {
      code: `const router = inject(Router); function read() { return router.url; }`,
      errors: [{ messageId: 'noRouterStateProp' }],
    },
    {
      code: `const router = inject(Router); const u = router.url;`,
      errors: [{ messageId: 'noRouterStateProp' }],
    },
    {
      code: `const router = inject(Router); router.events.subscribe(fn);`,
      errors: [{ messageId: 'noRouterStateProp' }],
    },
    {
      code: `const router = inject(Router); const s = router.routerState;`,
      errors: [{ messageId: 'noRouterStateProp' }],
    },
    {
      code: `const router = inject(Router); const nav = router.currentNavigation;`,
      errors: [
        {
          messageId: 'noRouterStateProp',
          data: {
            prop: 'currentNavigation',
            replacement:
              "injectRouterState() from '@ethlete/core' (its 'id' and 'trigger'), or injectRouterNavigationState() for the navigation's state",
            limit: " No replacement for 'is a navigation pending'.",
          },
        },
      ],
    },
  ],
});

/** @param {string} code */
const messageOf = (code) =>
  new Linter().verify(code, {
    plugins: { ethlete: { rules: { 'no-angular-router-api': rule } } },
    rules: { 'ethlete/no-angular-router-api': 'warn' },
  })[0]?.message;

test.each([
  ['inject(ActivatedRoute);', "the component's own route"],
  ['const router = inject(Router); router.url;', 'synchronous'],
  ['const router = inject(Router); router.events.subscribe(fn);', 'synchronous'],
  ['const router = inject(Router); router.currentNavigation();', 'is a navigation pending'],
])('the message for `%s` names what has no replacement', (code, limit) => {
  expect(messageOf(code)).toContain(limit);
});

test('a state read with a full replacement names no limit', () => {
  expect(messageOf('const router = inject(Router); router.routerState;')).not.toContain('No replacement');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iconUseOf } from './icon-use.mts';
import { partSource, SDK_BUNDLE_FIXTURE, sdkProject } from './sdk-use.fixture.mts';
import { innerClassesOf, sdkBundleOf, sdkUseOf } from './sdk-use.mts';

test('the bundle reader follows the compiled dependencies through every level', () => {
  const bundle = sdkBundleOf(SDK_BUNDLE_FIXTURE);

  assert.deepEqual(bundle.declarations.get('SelectComponent')?.inner, ['SelectOptionComponent']);
  assert.deepEqual([...innerClassesOf(['SelectComponent'], bundle)].sort(), [
    'SelectComponent',
    'SelectOptionComponent',
  ]);
  assert.deepEqual(bundle.classLists.get('SELECT_IMPORTS'), ['SelectComponent', 'SelectOptionComponent']);
});

test('sdkUseOf names each used SDK class with its users and the icons of every class it renders', () => {
  const { designRoot, remove } = sdkProject({ 'components/sort': partSource(['SelectComponent'], '<et-select />') });

  try {
    assert.deepEqual(
      [...sdkUseOf(designRoot, 'shop')].map(([className, { name, users, icons }]) => [className, name, users, icons]),
      [['SelectComponent', 'select', ['components/sort'], ['et-check', 'et-chevron']]],
    );
  } finally {
    remove();
  }
});

test('a class list import, an attribute selector and an icon by name or constant count by construction', () => {
  const { designRoot, remove } = sdkProject({
    'components/a': partSource(['SELECT_IMPORTS'], '@if (true) { <et-select-option /> }'),
    'components/b': partSource(['ButtonComponent'], '<button et-button><i etIcon="et-star"></i></button>'),
    'components/c': partSource(['STAR_ICON'], '<p>x</p>', 'const icons = [STAR_ICON];'),
    'components/d': partSource([], '<p>et-star in prose and a Select, <et-select /> not imported</p>'),
  });

  try {
    const uses = sdkUseOf(designRoot, 'shop');

    assert.deepEqual(uses.get('SelectOptionComponent')?.users, ['components/a']);
    assert.deepEqual(uses.get('ButtonComponent')?.users, ['components/b']);
    assert.equal(uses.has('SelectComponent'), false);
    assert.deepEqual(iconUseOf(designRoot, 'shop', 'foundations/icons'), ['et-check', 'et-star']);
  } finally {
    remove();
  }
});

test('a theme foundation using et-select is no SDK use', () => {
  const { designRoot, remove } = sdkProject({
    'foundations/colors': partSource(['SelectComponent'], '<et-select />', 'export const themes = [];'),
  });

  try {
    assert.equal(sdkUseOf(designRoot, 'shop').size, 0);
    assert.deepEqual(iconUseOf(designRoot, 'shop', 'foundations/icons'), []);
  } finally {
    remove();
  }
});

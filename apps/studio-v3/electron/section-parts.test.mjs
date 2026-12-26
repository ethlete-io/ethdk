import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pinPlaceOf, pinsOnCanvasOf } from '../src/app/canvas-layout.ts';
import { pickedComponentOf, sectionPartIdOf } from '../src/app/explorer-tree.ts';
import { isGeneratedDrawing } from './page-files.mjs';

const frameOf = (id, optionId = 'drawing') => ({
  id: `${id}:desktop`,
  round: null,
  optionId,
  device: 'desktop',
  adoptedRound: null,
  component: { id, name: id },
  page: { sections: [{ id: 'arbeiten' }, { id: 'tore' }] },
  x: 0,
  y: 0,
  w: 500,
  h: 300,
  contentH: 300,
});

for (const id of ['arbeiten', 'tore']) {
  test(`${id}: a note on the section opened alone names the section and stands in its drawing only`, () => {
    const place = pinPlaceOf({ frame: frameOf(sectionPartIdOf(id)), sectionId: null });
    assert.deepEqual(place, { sectionId: id, width: 500 });
    const pin = {
      ...place,
      id: 'n',
      round: null,
      adoptedRound: null,
      option: 'drawing',
      device: 'desktop',
      x: 9,
      y: 9,
    };
    const shownOn = (frame) => pinsOnCanvasOf({ frames: [frame] }, { pins: [pin] }).length;
    assert.equal(shownOn(frameOf(sectionPartIdOf(id))), 1);
    assert.equal(shownOn(frameOf(id)), 0, 'not on a component of the same id');
    assert.equal(shownOn({ ...frameOf(id, 'page'), component: undefined }), 0, 'not on the page');
  });

  test(`${id}: a section opened alone stays open under its next name`, () => {
    const parts = [{ id }, { id: 'neu' }, { id: sectionPartIdOf('neu') }];
    const renames = [{ [`elements/${id}`]: 'neu' }];
    assert.equal(pickedComponentOf(parts, { id: sectionPartIdOf(id), renames }), parts[2]);
  });

  test(`${id}: the files Studio writes for the drawings of a section are its own`, () => {
    assert.ok(isGeneratedDrawing(`elements/${id}/drawings/leer/leer.html`));
    assert.ok(isGeneratedDrawing(`elements/${id}/drawings/${id}/${id}.css`));
    assert.ok(!isGeneratedDrawing(`elements/${id}/${id}.drawings.html`));
  });
}

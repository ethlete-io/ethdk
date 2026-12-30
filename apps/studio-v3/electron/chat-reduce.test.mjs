import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handledCommentsOf, INITIAL, lineStandsOf, reduce, stoppableIdOf } from '../src/app/chat-reduce.ts';
import { steppedSectionsOf } from './step-places.mjs';

const KEY = 'p';
const PROJECT = { type: 'project', project: { path: '/a', name: 'a', products: [], view: {} } };
const OPEN = { type: 'open', productId: KEY, step: 'start' };
const SET = { step: 'fragen', questions: [{ id: 'q', text: 'Welche?', options: [] }] };
const ANSWERS = { q: ['a'] };
const picture = (name, more) => ({ path: `/${name}`, name, ...more });
const picked = (id, ...pictures) => ({ type: 'pictures-picked', id, picked: { pictures, refused: null } });
const sent = (more) => ({ type: 'sent', kind: 'user', id: 'm', text: 'los', ...more });

const chatAfter = (...actions) =>
  [PROJECT, OPEN, ...actions].reduce((state, action) => reduce(state, { key: KEY, ...action }), INITIAL).chats[KEY];

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;
const withoutLocalIds = (items) => items.map(({ id, ...item }) => (UUID.test(id) ? item : { id, ...item }));

const STEPS = ['logo', 'richtung', 'farben', 'schrift', 'abstaende', 'icons', 'startseite'];
const start = (step) => ({ type: 'start', step, rounds: [] });

test('the step follows the product from every step back to every earlier one', () => {
  for (const [at, reached] of STEPS.entries())
    for (const earlier of STEPS.slice(0, at))
      assert.equal(chatAfter(start(reached), start(earlier)).step, earlier, `${reached} back to ${earlier}`);
});

test('a question about a later step keeps its step while the product stays where it is', () => {
  const asked = { type: 'questions', set: { ...SET, step: 'startseite' } };
  assert.equal(chatAfter(start('logo'), asked, start('logo')).step, 'startseite');
  assert.equal(chatAfter(start(null), asked, start(null)).step, 'startseite');
});

const TABLE = [
  [
    'a text grows in its line',
    [
      { type: 'text', id: 't', text: 'Ha' },
      { type: 'text', id: 't', text: 'Hallo' },
    ],
    { items: [{ kind: 'agent', id: 't', text: 'Hallo' }] },
  ],
  [
    'an answer shown late stands before the message that came after it',
    [sent(), { type: 'text', id: 't', text: 'Fertig.', before: ['x', 'm'] }],
    {
      items: [
        { kind: 'agent', id: 't', text: 'Fertig.' },
        { kind: 'user', id: 'm', text: 'los' },
      ],
    },
  ],
  ['a sent message starts the work', [sent()], { busy: true, items: [{ kind: 'user', id: 'm', text: 'los' }] }],
  [
    'a held message waits for its files',
    [sent({ held: true })],
    { busy: false, items: [{ kind: 'user', id: 'm', text: 'los', held: true }] },
  ],
  [
    'a status shows while the agent works',
    [sent(), { type: 'status', text: 'liest' }],
    { busy: true, status: 'liest' },
  ],
  ['a status after the work is dropped', [{ type: 'status', text: 'liest' }], { busy: false, status: null }],
  [
    'the end of the work takes the thinking lines away',
    [sent(), { type: 'thinking-finished', id: 'd', text: 'hm' }, { type: 'busy', busy: false }],
    { busy: false, items: [{ kind: 'user', id: 'm', text: 'los' }] },
  ],
  ['an error is a line', [{ type: 'error', text: 'weg' }], { items: [{ kind: 'error', text: 'weg' }] }],
  [
    'the same open questions come once and move the step on',
    [
      { type: 'questions', set: SET },
      { type: 'questions', set: SET },
    ],
    { step: 'fragen', items: [{ kind: 'questions', set: SET, answered: null, next: undefined }] },
  ],
  ['a settled chat has no open questions', [{ type: 'questions', set: SET }, { type: 'settled' }], { items: [] }],
  [
    'a message takes only the open question for the next page away',
    [{ type: 'questions', set: SET, next: true }, sent()],
    { items: [{ kind: 'user', id: 'm', text: 'los' }] },
  ],
  [
    'a picked file is there once',
    [
      { type: 'pictures-arriving', id: '1' },
      picked('1', picture('a')),
      picked('1', picture('a'), picture('b')),
      { type: 'pictures-arrived', id: '1' },
    ],
    { arriving: [], picked: { pictures: [picture('a'), picture('b')], refused: null } },
  ],
  [
    'dropped files that still arrive stay away, a pasted one stays',
    [
      { type: 'pictures-arriving', id: '1' },
      picked('1', picture('a'), picture('p', { pasted: true })),
      { type: 'pictures-dropped' },
      picked('1', picture('b')),
    ],
    { arriving: [], picked: { pictures: [picture('p', { pasted: true })], refused: null } },
  ],
  [
    'a pasted file goes from the message',
    [
      { type: 'pictures-arriving', id: '1' },
      picked('1', picture('p', { pasted: true })),
      { type: 'pasted-dropped', path: '/p' },
    ],
    { picked: { pictures: [], refused: null } },
  ],
  [
    'a history is read once',
    [
      { type: 'history', items: [{ kind: 'agent', id: 'h', text: 'früher' }] },
      { type: 'history', items: [{ kind: 'agent', id: 'i', text: 'nochmal' }] },
    ],
    { historyRead: true, items: [{ kind: 'agent', id: 'h', text: 'früher' }] },
  ],
];

for (const [name, actions, expected] of TABLE) {
  test(name, () => {
    const chat = chatAfter(...actions);
    const fields = Object.fromEntries(Object.keys(expected).map((field) => [field, chat[field]]));

    assert.deepEqual(expected.items ? { ...fields, items: withoutLocalIds(fields.items) } : fields, expected);
  });
}

test('an answer closes its questions and starts the work', () => {
  const [question] = chatAfter({ type: 'questions', set: SET }).items;
  const chat = chatAfter(
    { type: 'history', items: [question] },
    { type: 'answered', itemId: question.id, answers: ANSWERS, held: false },
  );

  assert.equal(chat.busy, true);
  assert.deepEqual(chat.items, [{ ...question, answered: ANSWERS }]);
});

test('a held message takes the files that go along, without anything it leaves the chat', () => {
  const file = picture('a');
  const taken = { type: 'pictures-taken', messageId: 'm', held: true };
  const arrived = [{ type: 'pictures-arriving', id: '1' }, picked('1', file)];

  const chat = chatAfter(...arrived, sent({ held: true }), { ...taken, taken: [file] });
  assert.deepEqual(chat.picked.pictures, []);
  assert.deepEqual(chat.items, [{ kind: 'user', id: 'm', text: 'los', held: false, pictures: [{ name: 'a' }] }]);
  assert.deepEqual(chatAfter(sent({ held: true, text: '' }), { ...taken, taken: [] }).items, []);
});

test('another project drops the chats, the same one keeps them', () => {
  const open = [PROJECT, { key: KEY, ...OPEN }].reduce(reduce, INITIAL);

  assert.deepEqual(Object.keys(reduce(open, PROJECT).chats), [KEY]);
  assert.deepEqual(reduce(open, { type: 'project', project: { ...PROJECT.project, path: '/b' } }).chats, {});
});

test('an action for a chat that is not open changes nothing', () => {
  assert.equal(reduce(INITIAL, { key: 'x', type: 'text', id: 't', text: 'a' }), INITIAL);
});

test('a message, an answer and a pick begin work, an opened history and a further turn do not', () => {
  const old = { type: 'history', items: [{ kind: 'user', id: 'old', text: 'früher' }] };
  const asked = { type: 'questions', set: SET };
  const busy = (is) => ({ type: 'busy', busy: is });
  const beginsWith = (action, ...before) => {
    const state = [PROJECT, OPEN, ...before].reduce((last, one) => reduce(last, { key: KEY, ...one }), INITIAL);
    const { begun, items } = state.chats[KEY];

    return reduce(state, { key: KEY, itemId: items.at(-1)?.id, ...action }).chats[KEY].begun > begun;
  };

  assert.equal(chatAfter(old).begun, 0);
  assert.equal(beginsWith({ type: 'adopting' }, old), true);
  assert.equal(beginsWith({ type: 'adopting' }, old, busy(true)), true);
  assert.equal(beginsWith(sent(), old), true);
  assert.equal(beginsWith({ type: 'answered', answers: ANSWERS }, asked), true);
  assert.equal(beginsWith(busy(true), sent(), busy(false)), false);
});

test('what follows on an undone message is undone with it, and a pick inside a message offers no second way', () => {
  const items = [
    { kind: 'user', id: 'eins', text: 'eins' },
    { kind: 'user', id: 'zwei', text: 'zwei' },
    { kind: 'agent', id: 'antwort', text: 'Fertig.' },
    { kind: 'event', id: 'zeile', text: 'Geändert.', changeId: 'c1' },
    { kind: 'event', id: 'wahl', text: 'Gewählt.', changeId: 'c2' },
    { kind: 'user', id: 'drei', text: 'drei' },
    { kind: 'questions', id: 'offen', set: SET, answered: null },
  ];
  const stands = {
    eins: { state: 's1', undone: false },
    zwei: { state: 's2', undone: true },
    c1: { state: 's2', undone: true },
    c2: { state: 's3', undone: true },
  };
  const lines = [...lineStandsOf({ items, stands })];
  assert.deepEqual(
    lines.map(([id, { state, undone }]) => [id, state, undone]),
    [
      ['eins', 's1', false],
      ['zwei', 's2', true],
      ['antwort', null, true],
      ['zeile', null, true],
      ['wahl', 's3', true],
      ['drei', null, false],
      ['offen', null, false],
    ],
  );
});

test('only the message the agent works on can be stopped, as the last of the person, and never an answer', () => {
  const works = [{ type: 'product', productId: 'x' }, sent(), { type: 'delivered', ids: ['m'] }];
  const stoppable = (...actions) => stoppableIdOf(chatAfter(...actions));
  assert.equal(stoppable(works[0], sent()), null, 'not at the agent yet');
  assert.equal(stoppable(...works), 'm');
  assert.equal(stoppable(...works, sent({ id: 'n' })), 'm', 'one waits');
  assert.equal(stoppable(...works, sent({ id: 'n' }), { type: 'delivered', ids: ['n'] }), 'n');
  assert.equal(stoppable(...works, { type: 'delivered', ids: ['answer'] }), null);
  const pick = { type: 'delivered', ids: ['earlier', 'line'], isPick: true };
  assert.equal(stoppable(...works, pick), 'line');
  assert.equal(stoppable(...works, pick, { type: 'busy', busy: false }), null);
  assert.equal(stoppable(...works, pick, { type: 'delivered', ids: ['answer'] }), null);
  assert.equal(stoppable(...works, { type: 'status', text: '', round: { variants: [] } }), null, 'a round is drawn');
  assert.equal(stoppable(...works, { type: 'busy', busy: false }), null);
  const draws = [works[0], sent(), { type: 'delivered', ids: ['m'], isRound: true }];
  const drawn = { type: 'status', text: '', round: { variants: [] } };
  const beside = [sent({ id: 'n' }), { type: 'delivered', ids: ['n'], isBeside: true }];
  assert.equal(stoppable(...draws, drawn, ...beside), 'm', 'the round is still drawn');
});

test('a stop takes its lines out and gives text and pictures back before what is there', () => {
  const chat = chatAfter(
    sent({ id: 'old' }),
    sent(),
    { type: 'delivered', ids: ['m'] },
    { type: 'text', id: 't', text: 'Ich baue' },
    { type: 'pictures-arriving', id: 'p' },
    picked('p', picture('neu.png')),
    { type: 'stopping', id: 'm' },
    { type: 'taken-back', ids: ['m', 't'] },
    { type: 'busy', busy: false },
    { type: 'given-back', text: 'los', pictures: [picture('alt.png')] },
  );
  assert.deepEqual(
    chat.items.map(({ id }) => id),
    ['old'],
  );
  assert.equal(chat.givenBack, 'los');
  assert.deepEqual(
    chat.picked.pictures.map(({ name }) => name),
    ['alt.png', 'neu.png'],
  );
  assert.equal(chat.stop, null);
});

test('a waiting message can be taken back until the agent has it, and the running one goes on', () => {
  const works = [{ type: 'product', productId: 'x' }, sent(), { type: 'delivered', ids: ['m'] }];
  const waits = [...works, sent({ id: 'n' }), { type: 'waiting', ids: ['n'] }];
  assert.deepEqual(chatAfter(...works).waiting, {});
  assert.deepEqual(chatAfter(...works, sent({ id: 'n' })).waiting, { n: 'sent' });
  assert.deepEqual(chatAfter(...waits).waiting, { n: 'waits' });
  assert.deepEqual(chatAfter(...waits, { type: 'delivered', ids: ['n'] }).waiting, {});
  assert.deepEqual(chatAfter(...waits, { type: 'taking', id: 'n' }, { type: 'not-taken', id: 'n' }).waiting, {});
  const back = chatAfter(...waits, { type: 'taking', id: 'n' }, { type: 'taken-back', ids: ['n'] });
  assert.deepEqual([back.waiting, back.running, back.busy], [{}, ['m'], true]);
  assert.equal(stoppableIdOf(back), 'm');
});

test('a refused stop holds until the work ends', () => {
  const refused = [sent(), { type: 'stopping', id: 'm' }, { type: 'not-stopped', id: 'm' }];
  assert.deepEqual(chatAfter(...refused).stop, { id: 'm', isRefused: true });
  assert.equal(chatAfter(...refused, { type: 'busy', busy: false }).stop, null);
  assert.equal(chatAfter(sent(), { type: 'busy', busy: false }, { type: 'not-stopped', id: 'm' }).stop, null);
});

test('a comment is handled with its message or the answer to its question, and open again when that is undone', () => {
  const comments = [{ id: 'c' }];
  const message = { kind: 'user', id: 'm', text: '', comments };
  const answer = { kind: 'questions', id: 'a', set: SET, answered: ANSWERS };
  const state = (ids, undone) => ({ id: `s-${ids}`, ids, isFirst: false, isOutside: false, isCurrent: false, undone });
  const handled = (items, ...states) => [...handledCommentsOf({ items, states })];

  assert.deepEqual(handled([message]), []);
  assert.deepEqual(handled([message], state(['m'], false)), [['c', true]]);
  assert.deepEqual(handled([message], state(['m'], true)), [['c', false]]);
  assert.deepEqual(handled([message, answer], state(['a'], false)), [['c', true]]);
  assert.deepEqual(handled([message, answer], state(['m'], false), state(['a'], true)), [['c', true]]);
  assert.deepEqual(handled([message, { ...answer, next: true }], state(['a'], false)), []);
  assert.deepEqual(handled([message, { kind: 'user', id: 'n', text: 'x' }, answer], state(['a', 'n'], false)), []);
});

const ROUNDS = {
  tischlerei: { sectionRounds: [{ section: 'fragen', number: 1 }] },
  lagerleitstand: { layoutRounds: [{ number: 1 }, { number: 2 }], adoptedUpTo: { startseite: 1 } },
};

for (const [name, rounds] of Object.entries(ROUNDS)) {
  const state = (more) => ({ ...start('startseite'), ...more });
  const stepping = (on) => ({ type: 'stepping', stepping: on });
  const isStepAfter = (...actions) => chatAfter(state(), ...actions).isRoundStep;

  test(`${name}: a round a step brought counts as one of the step, whenever its state arrives`, () => {
    const brought = state({ ...rounds, stepsTaken: 1 });
    assert.equal(isStepAfter(stepping(true), brought, stepping(false)), true, 'before the end of the step');
    assert.equal(isStepAfter(stepping(true), stepping(false), brought), true, 'after the end of the step');
    assert.equal(isStepAfter(brought), true, 'in a second chat on the product');
    assert.equal(isStepAfter(brought, state({ stepsTaken: 2 })), true, 'taken away by the next step');
  });

  test(`${name}: a round the agent lands never counts as one of a step`, () => {
    assert.equal(isStepAfter(state(rounds)), false);
    assert.equal(isStepAfter(stepping(true), state(rounds)), false, 'while a step has not led anywhere yet');
    assert.equal(isStepAfter(state({ stepsTaken: 1 }), state({ ...rounds, stepsTaken: 1 })), false, 'after a step');
    assert.equal(chatAfter(state({ ...rounds, stepsTaken: 3 })).isRoundStep, false, 'in the first state of a chat');
  });

  for (const direction of ['undo', 'redo'])
    for (const change of ['foundation', 'every section'])
      test(`${name}: a later ${direction} of ${change} leaves an already open round alone`, () => {
        const brought = state({ ...rounds, stepsTaken: 1 });
        const unchanged = state({ ...rounds, stepsTaken: 2 });
        const ids = name === 'tischlerei' ? ['leistungen', 'fragen'] : ['kennzahlen', 'auftraege'];
        const texts = (text) =>
          new Map(ids.map((section) => [section, { place: { isOnPage: true, pageId: 'start', section }, text }]));
        const [before, after] = direction === 'undo' ? [texts('new'), texts('old')] : [texts('old'), texts('new')];
        const changed = change === 'foundation' ? ['foundations/colors/themes.ts'] : ['pages/start/page.css'];
        const sections = {
          type: 'sections-stepped',
          pageId: 'start',
          sections: steppedSectionsOf(before, after, { pageId: 'start', changed }),
        };
        const message = { type: 'text', id: 'm', text: 'Fertig.' };
        assert.deepEqual(sections.sections, []);

        for (const arrival of [
          [brought, message, stepping(false)],
          [message, stepping(false), brought],
        ]) {
          const opened = [stepping(true), ...arrival, brought, sections];
          assert.equal(isStepAfter(...opened), true, 'the opening step survives repeated state and a late state');
          for (const next of [
            [unchanged, stepping(false)],
            [stepping(false), unchanged],
          ]) {
            const after = [...opened, stepping(true), ...next, sections];
            assert.equal(isStepAfter(...after), false, 'the next step does not own the round');
            assert.equal(isStepAfter(...after, unchanged), false, 'another read cannot restore ownership');
          }
        }
      });
}

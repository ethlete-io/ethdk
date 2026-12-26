import { Component, computed, inject, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  injectSortableLabels,
  moveItem,
  provideSortableLabels,
  SORTABLE_ERROR_CODES,
  SORTABLE_IMPORTS,
  SORTABLE_ITEM_TOKEN,
  SORTABLE_LABELS,
  SORTABLE_LIST_TOKEN,
  SortableHandleDirective,
  SortableItemDirective,
  SortableListDirective,
  SortableSortChangeEvent,
} from '../index';
import { fakeLayout } from '../lib/testing/fake-layout';
import '../test-helpers';
import { Scenario, useScenario } from './harness';

const ROW_HEIGHT = 50;

type Team = { id: string; players: string[] };

const teamsOf = (...ids: string[]): Team[] => ids.map((id) => ({ id, players: [`${id}-1`, `${id}-2`] }));

@Component({
  selector: 'et-scenario-seeding',
  encapsulation: ViewEncapsulation.None,
  imports: [SORTABLE_IMPORTS],
  template: `
    <ol #seeds="etSortableList" [sortableDisabled]="locked()" (sortChange)="sortTeams($event)" etSortableList>
      @for (team of teams(); track team.id) {
        <li [id]="team.id" etSortableItem>
          <ul (sortChange)="sortPlayers(team.id, $event)" etSortableList>
            @for (player of team.players; track player) {
              <li [id]="player" etSortableItem></li>
            }
          </ul>
        </li>
      }
    </ol>
    <output>{{ seeds.isDragging() }}</output>
  `,
})
class SeedingComponent {
  teams = signal(teamsOf('team-a', 'team-b', 'team-c'));
  locked = signal(false);
  events: SortableSortChangeEvent[] = [];

  sortTeams(event: SortableSortChangeEvent) {
    this.events.push(event);
    this.teams.update((teams) => moveItem(teams, event));
  }

  sortPlayers(id: string, event: SortableSortChangeEvent) {
    this.teams.update((teams) =>
      teams.map((team) => (team.id === id ? { ...team, players: moveItem(team.players, event) } : team)),
    );
  }
}

@Component({
  selector: 'et-scenario-stray-item',
  imports: [SORTABLE_IMPORTS],
  template: `<div etSortableItem></div>`,
})
class StrayItemComponent {}

@Component({
  selector: 'et-scenario-stray-handle',
  imports: [SORTABLE_IMPORTS],
  template: `<div etSortableHandle></div>`,
})
class StrayHandleComponent {}

@Component({
  selector: 'et-scenario-track-list',
  encapsulation: ViewEncapsulation.None,
  imports: [SORTABLE_IMPORTS],
  template: `
    <ul (sortChange)="sort($event)" etSortableList>
      <li id="intro">Intro</li>
      @for (track of tracks(); track track) {
        <li [id]="track" [sortableLabel]="track" etSortableItem>
          <span [id]="track + '-handle'" etSortableHandle></span>
        </li>
      }
    </ul>
  `,
})
class TrackListComponent {
  tracks = signal(['alpha', 'bravo', 'charlie']);

  sort(event: SortableSortChangeEvent) {
    this.tracks.update((tracks) => moveItem(tracks, event));
  }
}

@Component({
  selector: 'et-scenario-sort-help',
  template: `{{ labels().keys }}`,
})
class SortHelpComponent {
  labels = injectSortableLabels();
}

@Component({
  selector: 'et-scenario-stop-status',
  template: `{{ text() }}`,
})
class StopStatusComponent {
  private list = inject(SORTABLE_LIST_TOKEN);
  private item = inject(SORTABLE_ITEM_TOKEN);

  text = computed(() => {
    if (this.item.isDragging()) return `Moving ${this.item.sortableLabel()}`;

    return this.list.isDragging() ? 'Waiting' : 'Ready';
  });
}

@Component({
  selector: 'et-scenario-route',
  encapsulation: ViewEncapsulation.None,
  imports: [
    SortableListDirective,
    SortableItemDirective,
    SortableHandleDirective,
    SortHelpComponent,
    StopStatusComponent,
  ],
  template: `
    <et-scenario-sort-help />
    <ol (sortChange)="sort($event)" etSortableList>
      @for (stop of stops(); track stop) {
        <li [id]="stop" [sortableLabel]="stop" etSortableItem>
          <button [id]="stop + '-handle'" type="button" etSortableHandle><span aria-hidden="true">≡</span></button>
          <et-scenario-stop-status />
        </li>
      }
    </ol>
  `,
  providers: [
    provideSortableLabels({
      handle: (name) => `Reorder stop ${name}`,
      keys: 'Space picks a stop up, the arrow keys move it.',
      lifted: ({ name, position, count }) => `${name} picked up, stop ${position} of ${count}`,
      moved: ({ name, position }) => `${name} is now stop ${position}`,
    }),
  ],
})
class RouteComponent {
  stops = signal(['Berlin', 'Hamburg', 'Bremen']);

  sort(event: SortableSortChangeEvent) {
    this.stops.update((stops) => moveItem(stops, event));
  }
}

@Component({
  selector: 'et-scenario-ranking',
  encapsulation: ViewEncapsulation.None,
  imports: [SORTABLE_IMPORTS],
  template: `
    <ul etSortableList>
      <li id="ranked" sortableLabel="Ada" etSortableItem></li>
    </ul>
  `,
  providers: [{ provide: SORTABLE_LABELS, useValue: () => ({ itemRole: 'ranked player' }) }],
})
class RankingComponent {}

const elementOf = (id: string) => {
  const element = document.getElementById(id);

  if (!element) throw new Error(`No #${id}`);

  return element;
};

const stackRows = () =>
  fakeLayout([
    {
      match: '[etSortableItem]',
      rect: (element) => ({
        top:
          [...(element.parentElement?.children ?? [])].indexOf(element) * ROW_HEIGHT +
          Number.parseFloat((element as HTMLElement).style.translate?.split(' ')[1] ?? '0'),
        height: ROW_HEIGHT,
      }),
    },
  ]);

const pointer = (type: string, target: EventTarget, clientY: number) =>
  target.dispatchEvent(new PointerEvent(type, { pointerId: 1, button: 0, clientX: 10, clientY, bubbles: true }));

const lift = (s: Scenario, id: string, options: { from: number; to: number }) => {
  pointer('pointerdown', elementOf(id), options.from);
  pointer('pointermove', document, options.to);
  s.tick();
};

const press = (s: Scenario, id: string, ...keys: string[]) => {
  for (const key of keys) {
    elementOf(id).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    s.tick();
  }
};

const drop = (s: Scenario, clientY: number) => {
  pointer('pointerup', document, clientY);
  s.tick(500);
};

const announcement = () => [...document.querySelectorAll('[aria-live]')].pop()?.textContent;

const takeError = (s: Scenario, code: number) => {
  s.tick(1);

  const index = s.errors.findIndex((entry) => String((entry.error as Error | undefined)?.message).includes(`${code}`));

  const error = index === -1 ? undefined : s.errors.splice(index, 1)[0]?.error;
  const context = s.errors.findIndex((entry) => entry.source === 'console.error' && typeof entry.error === 'object');

  if (context !== -1) s.errors.splice(context, 1);

  return error;
};

describe('sortable scenarios', () => {
  const scenario = useScenario();

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  const render = () => {
    const s = scenario();
    const fixture = TestBed.createComponent(SeedingComponent);

    document.body.append(fixture.nativeElement as HTMLElement);
    stackRows();
    s.tick();

    const app = fixture.componentInstance;

    return {
      s,
      app,
      order: () => app.teams().map((team) => team.id),
      dragging: () => (fixture.nativeElement as HTMLElement).querySelector('output')?.textContent,
    };
  };

  it('hands the app the two places of a drop, which moveItem takes as they are', () => {
    const { s, app, order, dragging } = render();

    lift(s, 'team-a', { from: 25, to: 125 });
    expect(dragging()).toBe('true');
    expect(order()).toEqual(['team-a', 'team-b', 'team-c']);

    drop(s, 125);
    expect(app.events).toEqual([{ previousIndex: 0, currentIndex: 2 }]);
    expect(order()).toEqual(['team-b', 'team-c', 'team-a']);
    expect(dragging()).toBe('false');
    expect(elementOf('team-a').style.translate || '').toBe('');
  });

  it('stays silent when the item lands where it was', () => {
    const { s, app } = render();

    lift(s, 'team-b', { from: 75, to: 125 });
    drop(s, 75);

    expect(app.events).toEqual([]);
  });

  it('ends the drag without an event when the app locks the list meanwhile', () => {
    const { s, app, dragging } = render();

    lift(s, 'team-a', { from: 25, to: 125 });
    app.locked.set(true);
    s.tick();
    expect(dragging()).toBe('false');

    drop(s, 125);
    expect(app.events).toEqual([]);
  });

  it('ends the drag when the dragged item leaves the data', () => {
    const { s, app, order, dragging } = render();

    lift(s, 'team-a', { from: 25, to: 125 });
    app.teams.update((teams) => teams.slice(1));
    s.tick();
    expect(dragging()).toBe('false');

    drop(s, 125);
    expect(app.events).toEqual([]);
    expect(order()).toEqual(['team-b', 'team-c']);
  });

  it('sorts the inner list of nested lists and leaves the outer one alone', () => {
    const { s, app, dragging } = render();

    lift(s, 'team-b-1', { from: 25, to: 75 });
    expect(dragging()).toBe('false');
    drop(s, 75);

    expect(app.events).toEqual([]);
    expect(app.teams()[1]?.players).toEqual(['team-b-2', 'team-b-1']);
  });

  it('sorts the inner list of nested lists by keyboard and leaves the outer one alone', () => {
    const { s, app } = render();

    elementOf('team-b-1').focus();
    press(s, 'team-b-1', ' ', 'ArrowDown', ' ');
    s.tick(500);

    expect(app.events).toEqual([]);
    expect(app.teams()[1]?.players).toEqual(['team-b-2', 'team-b-1']);
  });

  it('ends a lift by keyboard when the item leaves the data, and lifts the next one', () => {
    const { s, app, dragging } = render();

    elementOf('team-a').focus();
    press(s, 'team-a', 'Enter', 'ArrowDown');
    app.teams.update((teams) => teams.slice(1));
    s.tick(500);
    expect(dragging()).toBe('false');
    expect(announcement()).toBe('Sorting canceled, Item is no longer in the list');

    elementOf('team-b').focus();
    press(s, 'team-b', 'Enter', 'End', 'Enter');
    expect(app.events).toEqual([{ previousIndex: 0, currentIndex: 1 }]);
  });

  it('keeps the focus while a disabled list ends the lift', () => {
    const { s, app, dragging } = render();

    elementOf('team-a').focus();
    press(s, 'team-a', 'Enter', 'ArrowDown');
    app.locked.set(true);
    s.tick(500);

    expect(dragging()).toBe('false');
    expect(app.events).toEqual([]);
    expect(document.activeElement?.id).toBe('team-a');
  });

  it('sorts a list with handles around a row that is locked in its place', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(TrackListComponent);
    const host = fixture.nativeElement as HTMLElement;
    const rows = () => [...host.querySelectorAll('li')].map((row) => row.id);

    document.body.append(host);
    stackRows();
    s.tick();

    lift(s, 'intro', { from: 25, to: 125 });
    drop(s, 125);
    lift(s, 'alpha', { from: 75, to: 175 });
    drop(s, 175);
    expect(rows()).toEqual(['intro', 'alpha', 'bravo', 'charlie']);

    lift(s, 'alpha-handle', { from: 75, to: 175 });
    drop(s, 175);
    expect(rows()).toEqual(['intro', 'bravo', 'charlie', 'alpha']);

    elementOf('alpha-handle').focus();
    press(s, 'alpha-handle', ' ', 'Home', ' ');
    s.tick(500);
    expect(rows()).toEqual(['intro', 'alpha', 'bravo', 'charlie']);
    expect(document.activeElement?.id).toBe('alpha-handle');
  });

  it('sorts by keyboard with the words of the app, for the screen reader and in its own parts', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(RouteComponent);
    const host = fixture.nativeElement as HTMLElement;
    const rows = () =>
      [...host.querySelectorAll('li')].map(
        (row) => `${row.id}: ${row.querySelector('et-scenario-stop-status')?.textContent}`,
      );

    document.body.append(host);
    stackRows();
    s.tick();

    const handle = elementOf('Berlin-handle');
    const keys = 'Space picks a stop up, the arrow keys move it.';

    expect(host.querySelector('et-scenario-sort-help')?.textContent).toBe(keys);
    expect(handle.getAttribute('aria-description')).toBe(keys);
    expect(handle.getAttribute('aria-label')).toBe('Reorder stop Berlin');
    expect(rows()).toEqual(['Berlin: Ready', 'Hamburg: Ready', 'Bremen: Ready']);

    handle.focus();
    press(s, 'Berlin-handle', ' ');
    expect(announcement()).toBe('Berlin picked up, stop 1 of 3');
    expect(rows()).toEqual(['Berlin: Moving Berlin', 'Hamburg: Waiting', 'Bremen: Waiting']);

    press(s, 'Berlin-handle', 'ArrowDown');
    expect(announcement()).toBe('Berlin is now stop 2');

    press(s, 'Berlin-handle', ' ');
    s.tick(500);
    expect(announcement()).toBe('Berlin dropped at position 2 of 3');
    expect(rows()).toEqual(['Hamburg: Ready', 'Berlin: Ready', 'Bremen: Ready']);
    expect(document.activeElement?.id).toBe('Berlin-handle');
  });

  it('names a row by the role the app provides through the token', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(RankingComponent);

    document.body.append(fixture.nativeElement as HTMLElement);
    s.tick();

    expect(elementOf('ranked').getAttribute('aria-roledescription')).toBe('ranked player');
    expect(elementOf('ranked').getAttribute('aria-description')).toContain('Press Space or Enter to lift');
  });

  it('reports an item outside a list and a handle outside an item', () => {
    const s = scenario();

    TestBed.createComponent(StrayItemComponent);
    expect(takeError(s, SORTABLE_ERROR_CODES.ITEM_OUTSIDE_LIST)).toBeDefined();

    TestBed.createComponent(StrayHandleComponent);
    expect(takeError(s, SORTABLE_ERROR_CODES.HANDLE_OUTSIDE_ITEM)).toBeDefined();
  });
});

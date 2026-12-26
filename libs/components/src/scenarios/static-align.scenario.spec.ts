import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NAV_TAB_IMPORTS, PROGRESS_STEPS_IMPORTS, STAT_TILE_IMPORTS, TAB_IMPORTS } from '../index';
import '../test-helpers';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-static-align',
  imports: [TAB_IMPORTS, NAV_TAB_IMPORTS, PROGRESS_STEPS_IMPORTS, STAT_TILE_IMPORTS],
  template: `
    <et-tab-group align="center">
      <et-tab label="First">Content</et-tab>
    </et-tab-group>
    <et-nav-tabs align="end" />
    <et-progress-steps align="start">
      <et-progress-step stepState="current">Account</et-progress-step>
    </et-progress-steps>
    <et-stat-tile [value]="14" align="center" label="Matches" />
  `,
})
class StaticAlignComponent {}

describe('A static align on the components that take it as an input', () => {
  const scenario = useScenario();

  it('sets the input and leaves no native align attribute, which would align the content of the host', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(StaticAlignComponent);
    const host = fixture.nativeElement as HTMLElement;

    s.tick();

    const hosts = [...host.children] as HTMLElement[];

    expect(hosts.map((element) => element.dataset['align'])).toEqual(['center', 'end', 'start', 'center']);
    expect(hosts.filter((element) => element.hasAttribute('align'))).toEqual([]);
  });
});

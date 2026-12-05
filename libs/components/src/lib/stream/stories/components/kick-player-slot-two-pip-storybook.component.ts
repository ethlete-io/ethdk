import { Component, ViewEncapsulation, input } from '@angular/core';
import { RegisteredColorThemeName } from '@ethlete/core';
import { ButtonComponent } from '../../../button/button.component';
import { injectOverlayManager } from '../../../overlay/overlay-manager';
import { dialogOverlayStrategy } from '../../../overlay/strategies';
import { provideStreamConfig } from '../../stream-config';
import { STREAM_DEFAULT_COMPONENTS } from '../../stream-default-components';
import { provideStreamPip } from '../../stream-pip.provider';
import { STREAM_IMPORTS, STREAM_KICK_IMPORTS } from '../../stream.imports';
import { STREAM_SLOT_DEMO_STYLES } from './stream-slot-demo-styles';

@Component({
  selector: 'et-sb-kick-player-slot-two-pip-dialog-content',
  template: `
    <div class="min-h-[400px] p-6 bg-white text-black rounded-lg shadow-2xl">
      <p class="text-large font-semibold">Match details</p>
      <p class="mt-2 text-small">Two streams are playing in picture-in-picture.</p>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
})
class KickPlayerSlotTwoPipDialogContentComponent {}

@Component({
  selector: 'et-sb-kick-player-slot-two-pip-player',
  template: `
    <et-kick-player-slot
      #slot
      [channel]="channel()"
      [streamSlotPipControlsColor]="pipControlsColor()"
      class="block relative w-full aspect-video bg-black rounded mb-4"
    />

    <button (click)="slot.controls.pipActivate(() => openDialog())" et-button size="xs" type="button">
      {{ label() }}
    </button>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [STREAM_IMPORTS, STREAM_KICK_IMPORTS, ButtonComponent],
  providers: [
    ...provideStreamConfig({
      ...STREAM_DEFAULT_COMPONENTS,
    }),
    ...provideStreamPip({ pipChrome: { controlsColor: 'neutral' } }),
  ],
  styles: STREAM_SLOT_DEMO_STYLES,
})
class KickPlayerSlotTwoPipPlayerComponent {
  private overlayManager = injectOverlayManager();

  public channel = input.required<string>();
  public label = input.required<string>();
  public pipControlsColor = input<RegisteredColorThemeName>();

  protected openDialog() {
    this.overlayManager.open(KickPlayerSlotTwoPipDialogContentComponent, {
      strategies: dialogOverlayStrategy({ width: 'min(960px, 80%)' }),
    });
  }
}

@Component({
  selector: 'et-sb-kick-player-slot-two-pip',
  template: `
    <div class="p-5 flex flex-col gap-4">
      <et-sb-kick-player-slot-two-pip-player channel="xqc" label="Enter PIP first" pipControlsColor="chart-orange" />
      <et-sb-kick-player-slot-two-pip-player channel="asmongold247" label="Enter PIP second" />
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [KickPlayerSlotTwoPipPlayerComponent],
  styles: `
    et-sb-kick-player-slot-two-pip {
      display: block;
      max-width: 700px;
    }
  `,
})
export class KickPlayerSlotTwoPipStorybookComponent {}

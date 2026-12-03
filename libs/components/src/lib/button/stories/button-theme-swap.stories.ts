import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ColorTheme, provideColorThemesWithTailwind4 } from '@ethlete/core';
import { Meta, moduleMetadata, StoryObj } from '@storybook/angular';
import { ButtonComponent } from '../button.component';

const LIGHT_FILL = '118 227 175';
const DARK_FILL = '46 51 59';

const LIGHT_FILL_THEME: ColorTheme = {
  name: 'theme-swap-light-fill',
  isDefault: true,
  primary: {
    color: { default: LIGHT_FILL, hover: LIGHT_FILL, active: LIGHT_FILL, disabled: LIGHT_FILL },
    onColor: { default: '10 13 16' },
  },
};

const DARK_FILL_THEME: ColorTheme = {
  name: 'theme-swap-dark-fill',
  primary: {
    color: { default: DARK_FILL, hover: DARK_FILL, active: DARK_FILL, disabled: DARK_FILL },
    onColor: { default: '255 255 255' },
  },
};

@Component({
  selector: 'et-sb-button-theme-swap',
  template: `
    <div class="flex gap-2">
      <button [color]="swapped() ? DARK_FILL_THEME : LIGHT_FILL_THEME" (click)="toggleThemes()" et-button>First</button>
      <button [color]="swapped() ? LIGHT_FILL_THEME : DARK_FILL_THEME" (click)="toggleThemes()" et-button>
        Second
      </button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent],
  providers: provideColorThemesWithTailwind4([LIGHT_FILL_THEME, DARK_FILL_THEME]),
  styles: `
    @layer base {
      .et-color--theme-swap-light-fill {
        --et-tone-fill-rest: rgb(${LIGHT_FILL_THEME.primary.color.default});
        --et-tone-on-fill-rest: rgb(${LIGHT_FILL_THEME.primary.onColor.default});
      }

      .et-color--theme-swap-dark-fill {
        --et-tone-fill-rest: rgb(${DARK_FILL_THEME.primary.color.default});
        --et-tone-on-fill-rest: rgb(${DARK_FILL_THEME.primary.onColor.default});
      }

      :is(.et-color--theme-swap-light-fill, .et-color--theme-swap-dark-fill) {
        --et-tone-fill-hover: var(--et-tone-fill-rest);
        --et-tone-fill-focus: var(--et-tone-fill-rest);
        --et-tone-fill-active: var(--et-tone-fill-rest);
        --et-tone-fill-disabled: var(--et-tone-fill-rest);
        --et-tone-on-fill-hover: var(--et-tone-on-fill-rest);
        --et-tone-on-fill-focus: var(--et-tone-on-fill-rest);
        --et-tone-on-fill-active: var(--et-tone-on-fill-rest);
        --et-tone-on-fill-disabled: var(--et-tone-on-fill-rest);
      }
    }
  `,
})
class ButtonThemeSwapStorybookComponent {
  protected readonly LIGHT_FILL_THEME = LIGHT_FILL_THEME;
  protected readonly DARK_FILL_THEME = DARK_FILL_THEME;
  protected swapped = signal(false);

  protected toggleThemes() {
    this.swapped.update((swapped) => !swapped);
  }
}

export default {
  title: 'Components/Actions/Button/Theme Swap',
  component: ButtonThemeSwapStorybookComponent,
  decorators: [moduleMetadata({ imports: [ButtonThemeSwapStorybookComponent] })],
} as Meta<ButtonThemeSwapStorybookComponent>;

export const Default: StoryObj<ButtonThemeSwapStorybookComponent> = {};

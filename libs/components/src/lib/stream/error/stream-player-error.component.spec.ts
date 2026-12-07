import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../../test-helpers';
import { provideStreamLabels } from '../stream-labels';
import { STREAM_PLAYER_ERROR_CONTEXT_TOKEN } from './headless/stream-player-error.directive';
import { StreamPlayerErrorComponent } from './stream-player-error.component';

describe('StreamPlayerErrorComponent', () => {
  it('renders its heading as a paragraph, not a heading that would break the page outline', () => {
    TestBed.configureTestingModule({
      imports: [StreamPlayerErrorComponent],
      providers: [
        provideStreamLabels({ errorHeading: 'Playback failed' }),
        { provide: STREAM_PLAYER_ERROR_CONTEXT_TOKEN, useValue: { error: signal(null), retry: () => undefined } },
      ],
    });

    const fixture = TestBed.createComponent(StreamPlayerErrorComponent);
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const heading = host.querySelector('.et-stream-player-error-heading')!;

    expect(heading.tagName).toBe('P');
    expect(heading.textContent).toContain('Playback failed');
    expect(host.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
  });

  describe('retry button size', () => {
    const renderWithCardHeight = (height: number) => {
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);

      TestBed.configureTestingModule({
        imports: [StreamPlayerErrorComponent],
        providers: [
          { provide: STREAM_PLAYER_ERROR_CONTEXT_TOKEN, useValue: { error: signal(null), retry: () => undefined } },
        ],
      });

      const fixture = TestBed.createComponent(StreamPlayerErrorComponent);
      fixture.detectChanges();
      TestBed.tick();
      fixture.detectChanges();

      return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    };

    afterEach(() => vi.restoreAllMocks());

    it('uses the small button in a player of about 200px height', () => {
      expect(renderWithCardHeight(200).getAttribute('data-size')).toBe('sm');
    });

    it('keeps the default button in a tall player', () => {
      expect(renderWithCardHeight(400).getAttribute('data-size')).toBe('md');
    });
  });
});

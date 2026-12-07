import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import '../../../test-helpers';
import { provideStreamLabels } from '../stream-labels';
import { STREAM_USER_CONSENT_PROVIDER_TOKEN } from './headless/stream-consent.directive';
import { StreamConsentComponent } from './stream-consent.component';

describe('StreamConsentComponent', () => {
  let fixture: ComponentFixture<StreamConsentComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [StreamConsentComponent],
      providers: [
        provideStreamLabels({
          consentHeading: 'Consent required',
          consentDescription: 'Please grant consent',
          consentAccept: 'Accept',
        }),
      ],
    });
  });

  const render = () => {
    fixture = TestBed.createComponent(StreamConsentComponent);
    host = fixture.nativeElement;
    fixture.detectChanges();
  };

  it('displays lock icon', () => {
    render();
    const icon = host.querySelector('.et-stream-consent-icon');
    expect(icon).not.toBeNull();
  });

  it('displays consent heading', () => {
    render();
    const heading = host.querySelector('.et-stream-consent-heading');
    expect(heading?.textContent).toContain('Consent required');
  });

  it('displays consent description', () => {
    render();
    const description = host.querySelector('.et-stream-consent-description');
    expect(description?.textContent).toContain('Please grant consent');
  });

  it('renders accept button', () => {
    render();
    const button = host.querySelector('button');
    expect(button).not.toBeNull();
    expect(button?.textContent).toContain('Accept');
  });

  it('only renders the accept button when the handler has no settings callback', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: STREAM_USER_CONSENT_PROVIDER_TOKEN, useValue: { isGranted: signal(false), grant: vi.fn() } },
      ],
    });

    render();

    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('button')?.textContent?.trim()).toBe('Accept');
  });

  it('opens cookie settings without granting consent', () => {
    const handler = { isGranted: signal(false), grant: vi.fn(), openSettings: vi.fn() };
    TestBed.configureTestingModule({
      providers: [{ provide: STREAM_USER_CONSENT_PROVIDER_TOKEN, useValue: handler }],
    });

    render();

    const settingsButton = host.querySelectorAll('button')[1]!;
    expect(settingsButton.textContent?.trim()).toBe('Cookie settings');
    settingsButton.click();

    expect(handler.openSettings).toHaveBeenCalledOnce();
    expect(handler.grant).not.toHaveBeenCalled();
  });

  it('names the group after a plain paragraph, not a heading that would break the page outline', () => {
    render();

    const heading = host.querySelector('.et-stream-consent-heading')!;

    expect(heading.tagName).toBe('P');
    expect(host.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(host.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
  });
});

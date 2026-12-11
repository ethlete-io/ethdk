import { Component } from '@angular/core';
import { ButtonComponent, IconDirective } from '@ethlete/components';
import { provideSiteIcons } from '@design/foundations/icons';

@Component({
  selector: 'et-saitenatelier-review-cta',
  template: `
    <section class="wrap">
      <div class="review">
        <div>
          <h3>Zufrieden mit deinem Instrument?</h3>
          <p>Eine kurze Bewertung bei Google hilft einer kleinen Werkstatt sehr.</p>
        </div>
        <a
          class="pill"
          et-button
          variant="tonal"
          size="lg"
          href="https://www.google.com/maps/search/?api=1&query=Saitenatelier+Heikendorf"
        >
          Bei Google bewerten <i etIcon="et-arrow-right"></i>
        </a>
      </div>
    </section>
  `,
  imports: [ButtonComponent, IconDirective],
  providers: [provideSiteIcons()],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
      font-size: 16px;
      line-height: 1.6;
    }
    .wrap {
      width: 100%;
      max-width: 1200px;
      margin-inline: auto;
      padding-inline: calc(var(--et-spacing) * 10);
      box-sizing: border-box;
    }
    h2,
    h3 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.1;
    }
    p {
      margin: 0;
    }
    i[etIcon] {
      width: 18px;
      height: 18px;
    }
    h3 {
      font-size: 24px;
    }
    .review {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(var(--et-spacing) * 8);
      padding: calc(var(--et-spacing) * 8) calc(var(--et-spacing) * 10);
      border-radius: var(--et-radius-xl);
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 7%, var(--et-surface-background-solid));
    }
    .review div {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 2);
    }
    .review p {
      color: var(--et-surface-color-muted-solid);
    }
    .pill {
      --et-button-border-radius: var(--et-radius-full);
    }
    @container (max-width: 760px) {
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h3 {
        font-size: 21px;
      }
      .review {
        flex-direction: column;
        align-items: stretch;
        padding: calc(var(--et-spacing) * 6);
      }
    }
  `,
})
export class ReviewCta {}

@Component({
  selector: 'et-saitenatelier-review-cta-board',
  template: `<et-saitenatelier-review-cta />`,
  imports: [ReviewCta],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      padding-block: calc(var(--et-spacing) * 12);
      background: var(--et-surface-background-solid);
    }
  `,
})
export default class DirectionComponent {}

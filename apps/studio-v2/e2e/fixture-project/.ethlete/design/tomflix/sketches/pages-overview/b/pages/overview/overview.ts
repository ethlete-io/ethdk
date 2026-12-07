import { css, definePart, drawing, html } from '@design-system';

type Props = Record<string, never>;

export default definePart<Props>({
  name: 'pages/overview',
  render: () =>
    drawing(
      html`<main class="overview">Übersicht</main>`,
      css`
        .overview {
          padding: 16px;
        }
      `,
    ),
});

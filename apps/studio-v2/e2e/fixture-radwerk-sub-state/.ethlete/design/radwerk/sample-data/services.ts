import type { Service } from './shapes';

export default {
  inspektion: { name: 'Inspektion', price: '59 €', minutes: '60' },
  bremsen: { name: 'Bremsen', price: '35 €', minutes: '30' },
  schaltung: { name: 'Schaltung', price: '29 €', minutes: '30' },
  platten: { name: 'Platten', price: '15 €', minutes: '15' },
} satisfies Record<string, Service>;

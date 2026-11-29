---
'ethlete-studio': none
---

The test setup compiles the Angular component trees each spec imports in `beforeAll`, so no spec pays the cold compile in its first case; the per-spec warm-ups are gone and `styles.spec.ts` compiles Tailwind once.

---
'@ethlete/components': patch
---

Declare `date-fns` and `@date-fns/tz` as required peer dependencies: the main entry imports them, so a bundle without them failed with "Could not resolve "date-fns"". Package managers that install peers now install both.

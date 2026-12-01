---
'@ethlete/studio': none
---

The zombie reader case of the lib build lock spec spawns a child that outlives the shell's exec, so no early reap removes the zombie.

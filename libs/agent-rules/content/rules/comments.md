---
name: comments
description: Comments are an allowlist of four cases. Everything else gets deleted before the change is done.
kind: rule
scope: both
---

## Comments: almost none, and never for the reviewer of your change

**Write no comment unless it fits one of the four cases below.** This is an allowlist: anything
else gets **deleted** before you call the change done. Code that needs prose to be understood needs
a better name, a smaller function, or a type; fix that instead.

### The only comments allowed

1. **An ordering or timing constraint** a reasonable edit would break. Say what breaks.
2. **An invariant the types cannot express**, that a caller or future edit could violate.
3. **A workaround**, naming its concrete cause (browser bug, upstream issue, framework
   limitation) and linking it where a link exists, so the next reader can tell when it may go.
4. **Public API JSDoc** — what it does and how to call it, on something a lib actually exports.
   One or two sentences: no internals, history or rationale. In an application nothing is public
   API unless it lives in a shared lib other projects import.

Not "this is subtle", not "worth noting", not a heading over members, not a summary of the function.

Delete a comment unless **both** hold: a competent reader who never sees your diff would be
**surprised** without it, and a future edit could **break something** that it alone warns about.
Unsure counts as no: a missing comment costs a minute, a stale one misleads for years.

Two signs you over-commented: you wrote "because", or the diff adds more than a handful of comments.
The delete list and the final re-read are in {%skill:comment-rules%}; apply both before you call the change done.

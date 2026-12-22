# Studio v3 principles

The only place for them. A tool puts this page into every doc session and every Studio v3 subagent; keep it under 25 lines.
Only Tom changes a principle. A goal, a brief or a commit that breaks one stops and is named to Tom, never built.

1. **Studio never predicts a layout.** No fixed set of layout cases, no default for how an area looks or behaves (also on the
   phone), no example list that steers the agent. Studio reads what the agent drew. Test: hardcore brutalism stays possible.
2. **General, never for one case.** No code, prompt, check, format, UI text or question names a kind of content or a product
   ("card", "slide", "nav", film). It must hold for a shop, a craftsman, a club and an internal tool alike. An example Tom
   gives from a test is an example, never the rule.
3. **One part system.** A part exists because a page uses it; reuse before new; never two parts for one job.
4. **Parts plan first, markup second.** The agent matches the elements of a section to existing parts before it writes markup.
5. **SDK first** (with the SDK base): SDK components and theming, never a hand-built control or colour.
6. **Rules live in the agent prompt plus one lean check** that the agent fixes before the person sees the result. A finding never
   becomes its own round, question, gate or special rule. Prefer deleting a rule over adding one.
7. **No autonomous loop, no sketch or ready machinery.** The agent works in the open chat, one step at a time.
8. **The person sees the design and the decision at hand.** Tool internals and overviews stay with the agent.
9. **From v1 and v2 comes only a rule or model,** never code or machinery.

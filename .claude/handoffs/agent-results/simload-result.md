# simload: sim-shot waits for Safari to finish loading

Signal: Safari's accessibility tree (idb ui describe-all, iOS 18.6, iPhone 16). The control next to the address field has AXUniqueId
`StopButton` while loading and `ReloadButton` when done (locale independent; labels are German on the Mac). sim-shot polls once a
second on the Mac until StopButton is absent twice in a row, limit SIM_LOAD_TIMEOUT (default 30 s); at the limit it prints
"page still loading after Ns ..." to stderr and still takes the shot.

Slow page: python server on the Mac (:8765) that sends headers, sleeps 8 s, then the body (red "LOADED").

Before (old script): `sim-open http://127.0.0.1:8765/b2` then `sim-shot` at once -> simload-before.png: blank white page, blue load bar, StopButton present.
After (new script): `sim-open http://127.0.0.1:8765/d4` then `sim-shot simload-after.png` (took 11.6 s) -> LOADED rendered, reload icon shown.

Spec: two new cases in libs/agent-rules/src/lib/apple-remote.spec.ts, red on the old script (2 failed, 12 passed), green on the new (14 passed).
Mac load was 25-100+ during the run (never below 20 within 20 min); server stopped, simulator stopped with sim-stop.

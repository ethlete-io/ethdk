# Client run (B687)

`yarn client-run` copies `~/dev/tomflix` into `~/dev/client-runs/<stamp>/tomflix`, lets a headless client agent
work through `order.md` in the clean-slate sandbox, and judges the result from what Studio would show:
shots, frames, and the tree. The judge writes `findings.md` and `shots.json` into the run dir.

```bash
yarn client-run                                  # builds a scratch SDK (~5 min), runs, judges, removes the scratch
yarn client-run --sdk <built sdk copy>           # reuses a scratch copy with dist/libs/{cli,agent-rules}
yarn client-run --judge <run dir> [--sdk <dir>]  # judges an earlier run again, with that copy's cli
yarn client-run --from-run <run dir> --order <file> --sdk-commit <sha>
```

`--from-run` copies an earlier run's `tomflix` and `tomflix-home` into a new run dir, installs the SDK (built from
`--sdk-commit`, default HEAD, or taken from `--sdk`), and lets a fresh agent work through `--order` instead of
`order.md`. It does not judge; it registers the copy in Studio like a full run.

`expect.json` names what the order asks for; the judge reports a missing sketch or a wrong variant count. Its
`traps` list, per part, the traps 46 B shows; the order does not name them, and the judge reports each trap no
state of a sketch variant shows. `logoWhereExists` makes the judge report a state that shows a title without the
logo image `katalog.json` has for it.

The reference is the old Tomflix design, call 46 B (`--reference`, default `~/dev/tomflix-clean-home/alter-katalog`),
copied into the sandbox home as `~/alter-katalog`. The image set `~/bilder-von-tom` starts with the titles of
`trap-titles.json`: each shows a trap 46 B draws, with the 46 B fields (no poster, versions, novelty) laid over the
catalog.

The start setup is `tools/scripts/clean-slate-run/overlays/tomflix` plus `et design product new tomflix --base @ethlete/components --from-project tomflix --colors dark --accent <the accent of the 46 B catalog> --ground <the dark surface background of the 46 B catalog>`, run and committed in the copy: the run starts on the reference's dark colour base.

## When it runs

`yarn client-run --if-due` runs only when a run is due: no run yet, the last one is 7 days old (`--max-age-days`),
or a commit since its SDK commit (`run.json` in the run dir) touches the design cli, the skills, the order or the
sandbox. It is not due while an open `plans/QUEUE.md` row (table row or `Geparkt:` line) cites the last run's id
(`2026-11-25-0236`): it prints `client-run: not due - N findings of run <id> still open (B..., B...)`, because a new run
would only reproduce the queued defects. Cite the run id in the row text when a finding becomes a row. Otherwise it
prints `client-run: not due` and exits 0. The doc session calls it before each Tomflix session
with the human; a run without `run.json` (before B687 recorded it, or `--sdk`) counts by its age only.

Each run uses Claude usage and leaves its run dir (about 1 GB with `node_modules`) under `~/dev/client-runs`.

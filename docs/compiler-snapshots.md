# Why the compiler builds a live index

The [compiler worker](../packages/run-blood/src/wasi.worker.ts) receives
standard-library source bundled with the compiler. For a single build,
Blood imports those files with the application. For a batch or burst of
edits, the [workspace adapter](../packages/run-blood/compiler/workspace.blood)
asks Blood to index the library once and retain its declarations, methods
and runtime roots. Only the pinned standard library gets standard-library
privileges. User code and Blood Web remain separate packages.

We considered sending a prebuilt library snapshot. Blood's packed files
and sealed store both exceeded the [12 MiB compiler budget](maintenance.md#compiler-budgets).
The live index gave nearly the same repeat edit time as the sealed store
without a separate download or a persistent compiler store.

## Comparison behind the decision

Three rounds in Chrome 159 on macOS arm64 used local assets, Blood 0.0.30
and Blood Web 8c85c3e7. Each round rotated the variants and opened a fresh
browser context for each. The command changed from `6 * 7` to `6 * 8` to
start a session, then to `6 * 9` to reuse it. A separate fresh context
compiled the [scorekeeper](../examples/web/score.blood). The table shows
median time from `compile()` to executable bytes, excluding internet transfer.
Other tests ran concurrently. These figures compare prototypes. See the
[README](../README.md#performance) for the release measurements.

| Library | Compiler gzip | Cold command | Start session | Next edit | Cold scorekeeper |
| --- | ---: | ---: | ---: | ---: | ---: |
| Source with per-file projections | 10.99 MiB | 6.56 s | 4.33 s | 705 ms | 13.22 s |
| Packed files | 21.76 MiB | 5.38 s | 2.81 s | 673 ms | 12.00 s |
| Sealed store | 22.86 MiB | 4.84 s | 2.31 s | 273 ms | 11.46 s |
| Live index | 10.95 MiB | 6.52 s | 4.35 s | 276 ms | 13.06 s |

The first three used the same experimental compiler binary. The live index
used a separate build with the ordinary loader. Repeat edits took 61% less
time than the source baseline. Compiler linear memory after the third
command rose from 438 to 457 MiB. The first build changed little.

All variants produced byte-identical Wasm for the commands and scorekeeper.
Each also matched [100 selected examples](stdlib.md) and five native commands.
The index stays inside one worker. See [session lifetime](../architecture.md#automatic-incremental-compilation)
for when the runtime discards it.

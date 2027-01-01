# Preparing the standard library

The [package build](../packages/run-blood/scripts/engine.ts) runs the pinned
Blood compiler on the upstream standard library. Blood writes an immutable
query store and a lookup table for names, methods and runtime roots.
[The adapter](../packages/run-blood/compiler/stdlib.blood) uses Blood’s own
serialization, drops the duplicate inline catalog and omits CLI source maps.
The store and table travel together inside the compiler module. Only the
pinned standard library receives standard-library privileges.

The browser and Node open that store with Blood’s lazy reader. Loading the
index avoids parsing the full library on the first request. The compressed
module still downloads in full. Subsequent edits can keep the store live in
the [same worker](../architecture.md#automatic-incremental-compilation).
Application code and the Web and motion packages remain separate.

## Costs

| Measurement | 0.4.0 | Workspace preview |
| --- | ---: | ---: |
| Compressed compiler | 10.9 MiB | 22.1 MiB |
| Compressed LLVM | 21.7 MiB | 21.7 MiB |
| First command to LLVM IR | 4.44 s | 3.32 s |
| LLVM IR to executable | 1.74 s | 0.44 s |
| First command compiler memory | 318.5 MiB | 279.3 MiB |
| Edit session compiler memory | 455.3 MiB | 344.1 MiB |

These are [compiler budget runs](maintenance.md#compiler-budgets) on local
Chrome 159 with Blood 0.0.30. They include both the library change and the
common object optimization. They exclude network latency. The untrimmed
snapshot prototype measured 22.86 MiB compressed. Even after trimming,
the new compiler costs about 11 MiB more per uncached download. Slow
connections can erase the local time savings.

## Common LLVM objects

The [linker build](../packages/run-blood/scripts/linker.ts) asks Blood to
emit IR for two different commands. It keeps only exact matches at the same
position, compiles those units with the normal YoWASP flags and appends the
objects to the existing LLVM archive. They add about 40 KiB compressed.
The linker checks each input and object digest before use. It never caches
an application’s output or initial state.

The benefit depends on the program. In the prototype, another arithmetic
command shared 24 of 26 units. The scorekeeper shared only one of 41 with
the counter. The build therefore packages command objects only. For a fixed
UI, [build ahead of time](../packages/vite/) to skip both large downloads
and the full compilation cost.

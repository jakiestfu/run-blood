# How Run Blood runs a page

Run Blood compiles Blood source to WebAssembly in the browser. A page author supplies a script tag or calls the JavaScript API. Compilation runs locally, with no application build command or compilation service.

[Getting started](README.md#getting-started) · [API guide](site/docs/guide.mdx) · [Maintainer guide](docs/maintenance.md)

## One compilation pipeline

```mermaid
flowchart TD
    Inline["Inline text/blood"] --> Loader
    File["External .blood file"] --> Loader
    API["JavaScript API and REPL"] --> Loader
    Loader["Run Blood · load files and choose target"] --> Cache{"In memory?"}
    Cache -->|Hit| Wasm["WebAssembly module"]
    Cache -->|Miss| Disk{"Matching Wasm in Cache Storage?"}
    Disk -->|Validated hit| Wasm
    Disk -->|Miss or unavailable| Assets["Load Blood and LLVM in parallel"]
    Assets --> Policy{"Batch or recent build<br/>and JSPI available?"}
    Policy -->|No| Cold["One-shot workers"]
    Policy -->|Yes| Warm["Start or reuse workers for this target"]
    Cold --> Blood["Blood compiler and standard library"]
    Warm --> Index{"Standard library indexed?"}
    Index -->|No| Seed["Blood indexes names, methods and runtime roots"]
    Seed --> Blood
    Index -->|Yes| Blood
    Web["Blood Web and motion packages"] -->|UI only| Blood
    Assets --> LLVM["Unpack LLVM"]
    LLVM --> Units
    Blood -->|LLVM IR| Units{"Matching object in<br/>memory or storage?"}
    Units -->|No| Clang["Clang compiles changed units"]
    Units -->|Yes| Link["LLD links all objects in order"]
    Clang --> Link
    Link --> Save["Remember bytes in memory and try Cache Storage"]
    Save --> Wasm
    Built["Precompiled .wasm"] --> Wasm
    Wasm -->|WASI command| Host["Worker · standard streams and exit"]
    Wasm -->|Freestanding island| Renderer["Blood Web · mountIsland"]
    Host --> Text["Text or JSON"]
    Renderer --> DOM["DOM and events"]
```

The two destinations are browser interfaces for compiled modules. A command runs once and exits. An island stays alive to handle events. The browser's WebAssembly engine executes both. A failed build returns a diagnostic. Run Blood never retries the application in an interpreter.

## Responsibilities

| Responsibility | Owner |
| --- | --- |
| Syntax, type checking, generics and effects | Blood |
| Memory management and standard library | Blood |
| LLVM IR generation and target runtime | Blood |
| WebAssembly generation and linking | LLVM through YoWASP |
| DOM rendering, event dispatch and UI state transitions | Blood Web and the app |
| Loading sources and coordinating workers | Run Blood |
| Browser host integration, caching and cleanup | Run Blood |

Keep this boundary when adding support. Prefer the upstream package, compiler or renderer. New browser glue should solve a specific loading, lifecycle or host requirement. A separate implementation of a collection, UI widget or event format would need its own compatibility tests and drift from upstream.

## From source to executable bytes

1. [The loader](packages/run-blood/src/inline.ts) reads inline code or fetches `src` and collects preceding libraries. A conventional `app() -> web.App<…>` selects Blood Web. A regular `main` takes precedence. Authors can select a mount point with `data-mount`.
2. [The compiler coordinator](packages/run-blood/src/compiler.ts) validates inputs and queues memory-intensive builds. A runner holds up to 16 successful binaries in memory, keyed by target and ordered source contents, including libraries. Each runner loads one pinned toolchain. On a memory miss it looks for a matching binary in the origin’s [Cache Storage](packages/run-blood/src/cache.ts) before loading either toolchain asset. On a miss, the two requests start together. Blood can start compiling as soon as its module is ready. Each execution gets fresh state.
3. [The compiler worker](packages/run-blood/src/wasi.worker.ts) reads the pinned package sources from custom sections of `compiler.wasm.gz`. Blood's [workspace adapter](packages/run-blood/compiler/workspace.blood) loads the ordinary standard library sources and, for an island, the Web and motion packages. User files belong to a separate package. Blood checks and lowers the selected code to LLVM IR.
4. [The linker worker](packages/run-blood/src/linker.worker.ts) loads YoWASP from `clang.gz`, compiles the IR and links Blood's runtime. The public `compile()` API stops here and returns a copy of the Wasm bytes.
5. The loader runs the command or mounts the island. Supplying a prebuilt module skips the compiler and linker downloads in the module loader.

## Automatic incremental compilation

Script tags, the JavaScript API and the REPL use the same coordinator. There are two opportunities to skip work.

1. **Exact match.** The runner checks memory, then persistent storage, and returns a copy of a matching binary. This works in every supported browser and skips both build workers.
2. **Changed source.** When the scanner sees several runnable source tags, it signals a batch before the first build. Otherwise a single build uses one-shot workers. A new build within 30 seconds of a successful build can start a reusable session. The first build in that session populates it. Later builds can reuse work while the workers are alive.

The loader requires the compiler’s `run-blood.live` protocol marker before sending any source. Reusing a live query store requires WebAssembly JavaScript Promise Integration (JSPI). Other browsers run Blood from scratch and can still reuse saved LLVM objects. No extra asset, public option or script attribute is required.

- **Blood** builds a [live index](docs/compiler-snapshots.md) from the pinned standard library when the reusable worker starts. Blood publishes the library to its in-memory query store and retains the name table, method index and runtime roots. Only the standard library receives Blood’s `Std` trust. The worker imports application files and any Web packages separately on every build. The worker suspends the compiler at its next stdin read between requests. Each request supplies the complete current set of user files, including libraries. Blood determines which queries are still valid.
- **Clang and LLD** run in a separate worker. The worker checks its previous objects in memory and then looks in Cache Storage while YoWASP initializes. Clang compiles only missing units. The worker drops its in-memory object cache if the estimated size of IR and objects exceeds 32 MiB. LLD links the full set in the current order.
- **Lifetime.** A runner keeps at most one pair of reusable workers. It releases them after five seconds idle, 32 builds, a compiler memory allocation of 576 MiB or more at the end of a build, a change of build target, a failed or cancelled build, or a page hide. Reuse costs extra memory while active. The 16-entry binary cache survives worker cleanup. No program memory, output or UI state is cached.

The browser can suspend workers in a hidden tab. Compiler and linker deadlines count 60 seconds of visible time per stage across tab switches. A caller can still abort a hidden job. The 12-second command timeout runs independently of visibility. See the [compiler budgets](docs/maintenance.md#compiler-budgets) for the measurements used in CI.

Checks, tests and `preload()` only load Blood. Precompiled modules skip both build workers entirely.
A failed build can still download LLVM. The loader reports Blood diagnostics first
and lets a later build retry a failed asset request.

## Reuse across reloads

The build fingerprints the compiler archive, LLVM archive and both worker bundles.
The browser hashes this fingerprint with the target and ordered source contents,
including libraries. Identical code can share a binary across filenames because
names only label diagnostics. A changed toolchain or input selects a different key.

In a secure context the loader keeps up to 16 Wasm binaries of at most 1 MiB each
in the origin’s `run-blood-wasm-v1` cache, evicting the oldest entries first.
The key contains a digest. The response contains Wasm, which can include string
literals from the program. Treat this cache as site data accessible to other code
on the origin. On read the loader checks the stored digest and validates the Wasm.
If the browser blocks storage, evicts an entry or returns damaged data, the normal
compiler path still works. This cache does not store diagnostic results or test runs.

**Edits after reload.** The linker keeps one object per target and position in
`run-blood-objects-v1`, up to 64 positions per target and 256 KiB per object.
Each entry records a digest of its toolchain, target, position and complete
LLVM IR, plus a checksum of the object bytes. A miss only recompiles that unit.
The worker links the ordered set before saving replacements. This works
across worker restarts without storing Blood’s live query store or raw IR.
Like final binaries, objects can contain program literals.

## Entry points and host boundaries

**Programs.** The [entry adapter](packages/run-blood/compiler/main.blood) uses Blood's parser to identify the declared return type. Commands with an omitted return type, `()` or `u8` pass through unchanged. Blood handles stdio wiring and exit status. For script-only return types such as `i64` and `str`, the adapter adds a WASI entry that writes the result to standard output. The worker supports standard streams and exit. A nonzero exit rejects the call with the status and any captured output.

**Blood Web.** A component with an existing `bw_call` export keeps it. Otherwise the adapter supplies an entry that calls `web.host.dispatch_prod`. An `rb_name` export reports the registered name from `app()`, so renaming the file leaves the component working. The resulting zero-import island uses the same [Blood Web host](packages/run-blood/src/blood-web.ts) as a prebuilt island. Blood Web owns its wire format, state and DOM updates. Unmounting releases the island. Only mount trusted applications. They run on the page and can use the browser capabilities that Blood Web exposes.

**Compiler services.** `check()` and `diagnostics()` stop before code generation. `test()` delegates unit and parameterized cases to Blood's own VM test runner. That service does not run ordinary programs or UI components. A successful check does not prove that an external dependency or a required operating-system capability is available.

## What compatibility means

The workspace adapter currently calls internal Blood query and emission APIs. An upstream entry point that accepts in-memory packages, an entry and a target and returns diagnostics and LLVM IR would let us remove that adapter. Until then, the [compatibility workflow](.github/workflows/compat.yml) tests changes to both upstream projects.

The build includes upstream package sources. The host determines which operations a module can perform. Run Blood's WASI host supplies standard streams and exit handling. Blood Web supplies the page interface. See the [guide](site/docs/guide.mdx#limits) for browser limits.

[Standard library tests](docs/stdlib.md) compare native results with both CLI-built and browser-built Wasm. [Browser tests](test/browser.test.ts) exercise the loader, cancellation, caching, diagnostics and real component interactions. The [maintenance guide](docs/maintenance.md) covers toolchain updates and packaging.

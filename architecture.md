# How Run Blood runs a page

By default, run-blood compiles source to WebAssembly in the browser. A Node
build can do that work before deployment using the same Blood compiler,
standard library and LLVM linker. Both paths run the resulting module
in the browser.

[Getting started](README.md#getting-started) · [API guide](apps/site/docs/guide.mdx) · [Maintainer guide](docs/maintenance.md)

## One compilation pipeline

```mermaid
flowchart TD
    HTML["HTML with text/blood"] -->|vite build| Vite["Resolve local files and libraries"]
    Vite --> Node["Node precompile"]
    Build["Custom build script"] --> Node
    HTML -->|Source tags| Loader["run-blood in the browser"]
    API["JS API and REPL"] --> Loader
    Loader --> Cache{"Matching Wasm in memory or storage?"}
    Cache -->|Hit| Wasm["WebAssembly module"]
    Cache -->|Miss| Assets["Fetch Blood and LLVM in parallel"]
    Assets --> Workers{"Batch or recent build with JSPI?"}
    Workers -->|Yes| Live["Start or reuse workers for this target"]
    Workers -->|No| Cold["One-shot workers"]
    Cold --> Blood
    Live --> Blood
    Node --> Blood
    Std["Prepared Blood standard library"] --> Blood["Blood checks source and emits LLVM IR"]
    Web["Blood Web and motion"] -->|UI only| Blood
    Blood --> Units{"Matching LLVM object?"}
    Units -->|No| Clang["Clang compiles changed units"]
    Units -->|Yes| Link["LLD links all objects in order"]
    Clang --> Link
    Link -->|Node| Built["Content-hashed Wasm asset"]
    Link -->|Browser| Save["Cache successful builds"]
    Built --> Wasm
    Save --> Wasm
    Wasm -->|WASI command| Host["Worker · standard streams and exit"]
    Wasm -->|Freestanding island| Renderer["Blood Web · mountIsland"]
    Host --> Text["Text or JSON"]
    Renderer --> DOM["DOM and events"]
```

A command runs in a worker, writes output and exits. A Blood Web app
stays mounted to handle events. The browser executes both as WebAssembly.
A failed build returns a diagnostic.

## Responsibilities

| Responsibility | Owner |
| --- | --- |
| Syntax, type checking, generics and effects | Blood |
| Memory management and standard library | Blood |
| LLVM IR generation and target runtime | Blood |
| WebAssembly generation and linking | LLVM through YoWASP |
| DOM rendering, event dispatch and UI state transitions | Blood Web and the app |
| Loading sources and coordinating workers | run-blood |
| Browser host integration, caching and cleanup | run-blood |

run-blood provides the browser interfaces. Blood owns language semantics
and standard library behavior. Blood Web owns the rendering protocol.

## From source to executable bytes

1. [The loader](packages/run-blood/src/inline.ts) reads inline code or fetches `src` and collects preceding libraries. A conventional `app() -> web.App<…>` selects Blood Web. A regular `main` takes precedence. Authors can select a mount point with `data-mount`.
2. [The compiler coordinator](packages/run-blood/src/compiler.ts) validates inputs and queues memory-intensive builds. A runner holds up to 16 successful binaries in memory, keyed by target and ordered source contents, including libraries. Each runner loads one pinned toolchain. On a memory miss it looks for a matching binary in the origin’s [Cache Storage](packages/run-blood/src/cache.ts) before loading either toolchain asset. On a miss, the two requests start together. Blood can start compiling as soon as its module is ready. Each execution gets fresh state.
3. The [compiler host](packages/run-blood/src/wasi.ts) sends the pinned standard library as a binary frame before accepting application text. Blood opens its own immutable store and [imports the application](packages/run-blood/compiler/script.blood) in a separate package. Web and motion enter the request only for UI builds. Blood checks and lowers the selected code to LLVM IR.
4. [The linker](packages/run-blood/src/link.ts) runs YoWASP from `clang.gz`. It checks for matching objects from the previous build, the archive and browser storage. Clang compiles missing units. LLD links the complete ordered set. The public `compile()` API returns a copy of the Wasm bytes.
5. The loader runs the command or mounts the island. Supplying a prebuilt module skips the compiler and linker downloads in the module loader.

The browser reports each stage through `onProgress`. Script tags and
`<blood-app>` forward the same phases as `blood:progress` events. A cold run
starts the toolchain downloads together, compiles the source, links the
program and runs it. A cache hit or prebuilt program reports only `running`.
The standalone bundle already contains the compiler, so it skips `downloading`.

## Ahead-of-time compilation

The [Vite plugin](packages/vite/src/index.ts) parses HTML with parse5 during
production builds. Each local script sees the preceding libraries in document
order. It registers external sources as watch files and replaces each entry with
a reference to the resulting asset. A changed binary gets a new URL.

The plugin selects the `run-blood-prebuilt` package export condition for
`run-blood/auto`. This builds the same scanner and browser hosts without
the linker worker or the two archive URLs. Vite never sees those assets.
Use `blood({ compiler: true })` for dynamic source. Direct `run-blood` imports
and the development server keep the full runtime.

[Node’s precompile function](packages/run-blood/src/build.ts) reads the same
two archives from the installed package. It shares [input validation and diagnostics](packages/run-blood/src/input.ts),
[WASI](packages/run-blood/src/wasi.ts) and [linking](packages/run-blood/src/link.ts)
with the browser. It returns bytes, a target and a content-derived filename.
The build never executes a guest program. In the browser `data-wasi` sends a
compiled command to `runWasm`. An island URL goes to `mount`. These skip both
compiler downloads. The [homepage](apps/site/main.ts) compiles on **Run** unless you
select **Use prebuilt Wasm**. That option loads the same examples compiled
by the [site build](apps/site/build.ts) with the Node API.

The site uses this path for [docs search](apps/site/search.blood) on all three
pages. Opening the dialog calls [`mount`](apps/site/search.ts) with the precompiled
module URL and a section index generated from the guide. Blood Web handles the
input, filters the list and renders links. Closing the dialog aborts the mount.

## Automatic incremental compilation

Script tags, the JavaScript API and the REPL use the same coordinator. There are two opportunities to skip work.

1. **Exact match.** The runner checks memory, then persistent storage, and returns a copy of a matching binary. This works in every supported browser and skips both build workers.
2. **Changed source.** When the scanner sees several runnable source tags, it signals a batch before the first build. Otherwise a single build uses one-shot workers. A new build within 30 seconds of a successful build can start a reusable session. The first build in that session populates it. Later builds can reuse work while the workers are alive.

The loader requires the compiler’s `run-blood.prepared` protocol marker before sending any source. Reusing a live query store requires WebAssembly JavaScript Promise Integration (JSPI). Other browsers start a fresh compiler and can still reuse saved LLVM objects. No extra asset, public option or script attribute is required.

- **Blood** opens a [prepared standard library](docs/compiler-snapshots.md) once per compiler worker. Only the standard library receives `Std` trust. The worker suspends at the next stdin read between requests. Each edit supplies the complete current set of application and library files. Blood determines which queries are still valid.
- **Clang and LLD** run in a separate worker. The [package build](packages/run-blood/scripts/linker.ts) compiles two commands and stores only common objects in the LLVM archive. Each lookup matches target, position and complete IR, then checks the object digest against the build’s index. Missing or damaged objects fall through to normal compilation. The worker drops in-memory objects above 32 MiB of estimated IR and object storage.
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

The build uses the pinned upstream packages. The host determines which operations a module can perform. The run-blood WASI host supplies standard streams and exit handling. Blood Web supplies the page interface. See the [guide](apps/site/docs/guide.mdx#limits) for browser limits.

[Standard library tests](docs/stdlib.md) compare native results with both CLI-built and browser-built Wasm. [Browser tests](test/browser.test.ts) exercise the loader, cancellation, caching, diagnostics and real component interactions. The [maintenance guide](docs/maintenance.md) covers toolchain updates and packaging.

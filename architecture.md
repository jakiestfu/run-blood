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
    Imports[".blood imports"] --> Vite
    Vite --> Node["Node precompile"]
    Build["Custom build script"] --> Node
    HTML -->|Source tags| Loader["run-blood in the browser"]
    API["JS API and REPL"] --> Loader
    Loader -->|load visible| Visible["Wait for container intersection"]
    Visible -->|Source| Cache
    Visible -->|Prebuilt| Wasm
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
    Blood -->|Unresolved namespace| Local["Load namespace file beside entry"]
    Local -->|Browser| Cache
    Local -->|Build| Node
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
    Renderer <-->|Scoped JSON broadcasts| JS["Island send and on"]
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

[Local resolution](packages/run-blood/src/input.ts) follows Blood’s unbound-name
diagnostic. For `tools.math.add()`, the loader looks for `tools/math.blood`
under the entry directory, checks its namespace and retries with the added source.
The same rule handles transitive references. The 64-file and 256 KiB limits
apply to the whole program. The Node build also checks real paths to keep
symlink targets inside the entry directory. In-memory source needs an explicit
base URL or supplied libraries.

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

An imported `.blood` file exports a URL. Vite emits the compiled asset in
production. In development the plugin compiles the imported module on its
first request and reuses the result until the source changes. A `?raw` import
keeps Vite’s normal source text behavior.

The plugin selects the `run-blood-prebuilt` package export condition for
`run-blood` and `run-blood/auto`. The two entries share one runtime without
the linker worker or the archive URLs. Use `blood({ compiler: true })` for
dynamic source. Development keeps the full runtime.

[Node’s precompile function](packages/run-blood/src/build.ts) reads the same
two archives from the installed package. It shares [input validation and diagnostics](packages/run-blood/src/input.ts),
[WASI](packages/run-blood/src/wasi.ts) and [linking](packages/run-blood/src/link.ts)
with the browser. It returns bytes, a target and a content-derived filename.
The build never executes a guest program. In the browser `data-wasi` sends a
compiled command to `runWasm`. An island URL goes to `mount`. These skip both
compiler downloads. The [homepage](apps/site/main.ts) and [REPL](apps/site/repl/main.ts)
use precompiled Wasm for unchanged example programs and Blood Web apps.
Editing the source, adding a file or changing the mode selects the browser
compiler. Tests and the intentional type error always use the compiler.

## Mount lifecycle

[The scanner](packages/run-blood/src/inline.ts), `<blood-app>` and direct calls
share [one mount per container](packages/run-blood/src/mounts.ts). `ready()`
waits for the initial scan. A visible-only mount snapshots its libraries and
waits for intersection independently, before fetching the app or renderer.
`whenMounted()` observes the same result as `mount()`. The scanner records
errors that occur before mounting, including failed library dependencies.
Replacing or aborting
a mount releases its subscriptions and view.

For an entry with `@derive(std.Json, web.Wire)` on `Props`, the [compiler
driver](packages/run-blood/compiler/main.blood) reads Blood’s parsed derivations
and appends the [JSON adapter](packages/run-blood/compiler/props.blood) unless
the entry supplies `rb_props`. Blood handles decoding and Blood Web handles
wire encoding.

Blood Web’s `Subs.broadcast` and `Cmds.broadcast` already deliver strings.
[The build](packages/run-blood/scripts/web.ts) applies a small
[proposed Blood Web API](packages/run-blood/patches/blood-web-broadcasts.patch)
to the bundled host. `scopeBroadcasts(root, "js:")` routes matching topics
to one mount. Other topics keep Blood Web’s document bus. Closing the scope
discards queued messages for the old view.
[The island handle](packages/run-blood/src/blood-web.ts) serializes JSON at
the JavaScript boundary. This routing isolates messages. Apps still run on the page.
Mount only trusted applications.

### How the site uses both paths

[Each page](apps/site/) declares a Blood Web component with a local
`text/blood` script and `data-mount`. In production, [Vite](apps/site/vite.config.ts)
turns each tag into a Wasm URL. The loader mounts that component before any
example runs. The published pages keep the compiler available on demand
because visitors can edit and run new programs.

| Component | Blood Web handles | Browser integration |
| --- | --- | --- |
| [Homepage](apps/site/home.blood) | Example selection and Run control | [Source buffers, copy, REPL links and execution](apps/site/main.ts) |
| [Guide](apps/site/components/navigation.blood) | Section links, current heading and mobile menu | [Measure scroll position and run examples](apps/site/docs/main.ts) |
| [REPL](apps/site/repl/editor.blood) | Toolbar, file dialogs, mode and auto-run toggle | [Sharing, local files and imports](apps/site/repl/main.ts) |
| [Search](apps/site/components/search.blood) | Query state, filtering and result links | [Mount on open](apps/site/components/search.ts) with the generated guide index, unmount on close |

Both pages consume the same [`<blood-repl>`](packages/run-blood/src/repl.ts)
export as external sites. Its shadow root contains [file tabs](packages/run-blood/src/tabs.ts),
an [editor](packages/run-blood/src/editor.ts) and the output panel. Site controls
call `run()` and `stop()`. A standalone element supplies its own toolbar.
The full REPL places the component’s `examplePicker` in the Blood Web toolbar.
The homepage reserves the compact panel’s height before the module loads.

`repl.options` uses `MountOptions`, which extends `RunOptions`. For each run
the element snapshots the entry and libraries, combines cancellation signals
and delegates to `run`, `test`, `mount` or `runWasm`. The site passes a precompiled
URL for unchanged example programs. A new run, edit or disconnect cancels
active work. Each instance releases its own highlighting worker when removed.

The site loads `auto.js` and `repl.js` from the same build. Both import `index.js`,
so all editors on a page share the runtime’s compiler queue and cache.
The shadow root isolates styles. Code executes with the host page’s origin.
The optional hosted iframe uses the same component on the REPL page.
Only the full site handles URL fragments, GitHub imports and sharing.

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

In a secure context the loader keeps up to 16 entries in the origin’s
`run-blood-wasm-v1` cache, evicting the oldest first. A partial input can
point to the next missing namespace. On reload the browser fetches that file
again before looking up the expanded input. An edit changes the key.
A complete entry stores up to 1 MiB of Wasm, which can include string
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

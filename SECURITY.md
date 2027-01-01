# Security

[Report a vulnerability privately](https://github.com/jakiestfu/run-blood/security/advisories/new).
Include the package and version, browser or build environment, a minimal
reproduction, and what data or capabilities are exposed. Remove credentials
and private source code. Keep exploit details out of public issues and REPL links.

## Running code

Use trusted programs and dependencies. A compiler worker keeps work off
the main thread. It does not make untrusted programs safe. Blood Web apps
can use the page’s DOM, network and storage. Build-time compilation runs
tools on the build machine.

Review shared programs before pressing **Run**. REPL links include source
in the URL fragment, so anyone with the link can read it. For deployments,
pin an npm version and serve the loader and toolchain from the same build.

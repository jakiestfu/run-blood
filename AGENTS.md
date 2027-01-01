# Feature scope

Every new feature should answer one question:

**Does this make it easier to run existing Blood or Blood Web code in a browser?**

Use the upstream compiler, libraries and renderer. Keep run-blood focused on
loading source, coordinating compilation and hosting the result in a browser.

Write `run-blood` in prose. Keep “Run Blood” in titles and the wordmark.

During 0.x, keep one current API and compiler protocol. Update callers, tests
and docs together when an interface changes. Remove retired paths and aliases.

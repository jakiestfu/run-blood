# Run Blood for HTML

Highlight Blood inside `<script type="text/blood">` in HTML documents.
The extension includes Blood's TextMate grammar and has no executable code.
Use [Blood's own extension](https://github.com/anomalyco/blood/tree/dev/editors/textmate)
for standalone `.blood` files.

Download the VSIX from [Run Blood releases](https://github.com/jakiestfu/run-blood/releases).
In VS Code, run **Extensions: Install from VSIX…** and choose the downloaded file.
Open an HTML file and check the colors inside the second script.

```html
<script type="module" src="https://unpkg.com/run-blood@latest/dist/auto.js"></script>
<script type="text/blood">
  namespace demo
  pub fn main() -> i64 { 42 }
</script>
```

To build from source, run `pnpm install --frozen-lockfile` and `pnpm build:vscode`
from the repository root. The VSIX is written to `dist/`.

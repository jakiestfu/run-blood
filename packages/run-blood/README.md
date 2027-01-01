# Run Blood

Run [Blood](https://github.com/anomalyco/blood) in the browser. This unofficial
loader runs source in a WebAssembly worker and loads [Blood Web](https://github.com/anomalyco/blood-web)
on demand to mount interactive views.

```sh
npm install run-blood
```

Import the loader in your browser entry point.

```ts
import "run-blood/auto";
```

Then put a program in your HTML.

```html
<script type="text/blood">
  namespace math
  pub fn main() -> i64 { 6 * 7 }
</script>
```

Use `src="main.blood"` to load an external file. For programmatic use,
import `run`, `test` or `mount` from `run-blood`. If you're on npm 0.1.1,
add `data-package="blood-web" data-mount="#app"` for Blood Web and provide
a matching mount element.

[Guide and limitations](https://jakiestfu.github.io/run-blood/docs/) · [REPL](https://jakiestfu.github.io/run-blood/repl/) · [Repository](https://github.com/jakiestfu/run-blood)

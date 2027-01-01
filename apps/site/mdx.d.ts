import type { JSX as Preact } from "preact";

// MDX's component types look up the selected JSX runtime globally.
declare global {
  namespace JSX {
    type Element = Preact.Element;
    type ElementClass = Preact.ElementClass;
    type IntrinsicElements = Preact.IntrinsicElements;
  }
}

// Scoped to Blood Web's bundled renderer. Keep script elements out of the
// mount without parsing Blood source or changing the page's document methods.
function check<T extends Element>(element: T): T {
  if (element.localName.toLowerCase() === "script") throw Error("Blood Web cannot mount script elements.");
  return element;
}

const create = (tag: string) => check(globalThis.document.createElement(tag));
const createNS = (ns: string, tag: string) => check(globalThis.document.createElementNS(ns, tag));
export { create as "document.createElement", createNS as "document.createElementNS" };

declare module "*.blood" {
  const source: string;
  export default source;
}

declare module "*.wasm.gz" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}

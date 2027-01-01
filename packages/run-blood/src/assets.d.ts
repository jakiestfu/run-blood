declare module "*.wasm.gz" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}

declare module "blood-web/core" {
  interface Runtime {
    call(op: number, id: number, input: Uint8Array): Uint8Array;
  }
  export function hexToBytes(hex: string): Uint8Array;
  export function loadWasmInstance(url: string): Promise<Runtime>;
  export function mountIsland(root: HTMLElement, runtime: Runtime, id: number, name: string): { unmount(): void };
}

declare module "*.gz" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}

declare module "blood-web/core" {
  interface Runtime {
    ex?: {
      memory: WebAssembly.Memory;
      blood_alloc(size: number, align: number): number;
      blood_free(ptr: number, size: number): void;
      rb_name?(out: number, capacity: number): bigint;
      rb_props?(input: number, size: number, out: number, capacity: number): bigint;
    };
    call(op: number, id: number, input: Uint8Array): Uint8Array;
  }
  export function loadWasmInstance(url: string): Promise<Runtime>;
  export function preloadFeatures(features: string): Promise<unknown>;
  export function mountIsland(root: HTMLElement, runtime: Runtime, id: number, name: string, props?: Uint8Array): { unmount(): void };
}

declare module "blood-web/host" {
  export function scopeBroadcasts(root: HTMLElement, prefix: string): {
    send(topic: string, data: string): void;
    on(topic: string, listener: (data: string) => void): () => void;
    close(): void;
  };
}

declare module "*.css" {
  const css: string;
  export default css;
}

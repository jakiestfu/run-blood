export interface Evaluation {
  module: WebAssembly.Module;
  source: string;
}

export type Result = { value: string } | { error: string };

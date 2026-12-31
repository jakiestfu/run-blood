export interface Evaluation {
  module: WebAssembly.Module;
  source: string;
  library: string[];
}

export type Result = { value: string } | { error: string };

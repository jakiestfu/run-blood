export interface Evaluation {
  module: WebAssembly.Module;
  source: string;
  command?: boolean;
}

export type Result = { value: string } | { error: string };

export const flags = ["-Oz", "-msimd128", "-mbulk-memory", "-Wno-override-module", "-nostdlib"];

export function objectInput(web: boolean, index: number, ir: string) {
  const slot = (web ? "web/" : "wasi/") + index;
  return { slot, input: slot + "\0" + ir };
}

import { run } from "./index.js";
import { install } from "./inline.js";

declare global {
  interface Window {
    BloodInline: Readonly<{ run: typeof run }>;
  }
}

install(run);

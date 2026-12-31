import { run, test, type BloodRuntime } from "./index.js";
import { install } from "./inline.js";

declare global {
  interface Window {
    BloodInline: Readonly<BloodRuntime>;
  }
}

install({ run, test });

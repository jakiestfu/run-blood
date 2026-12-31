import { run, test, type BloodRuntime, type BloodError, type TestReport } from "./index.js";
import { install } from "./inline.js";

declare global {
  interface GlobalEventHandlersEventMap {
    "blood:result": CustomEvent<string | TestReport>;
    "blood:error": CustomEvent<BloodError>;
  }

  interface Window {
    BloodInline: Readonly<BloodRuntime>;
  }
}

install({ run, test });

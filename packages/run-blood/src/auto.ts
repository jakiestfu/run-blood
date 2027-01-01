import { run, test, mount, type BloodRuntime, type BloodError, type BloodIsland, type TestReport } from "./index.js";
import { install } from "./inline.js";

declare global {
  interface GlobalEventHandlersEventMap {
    "blood:mount": CustomEvent<BloodIsland>;
    "blood:result": CustomEvent<string | TestReport>;
    "blood:error": CustomEvent<BloodError>;
  }

  interface Window {
    RunBlood: Readonly<BloodRuntime>;
    /** @deprecated Use RunBlood. */
    BloodInline: Readonly<BloodRuntime>;
  }
}

install({ run, test, mount });

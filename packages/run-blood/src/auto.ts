import * as runtime from "./index.js";
import type { BloodRuntime, BloodError, BloodIsland, TestReport } from "./index.js";
import { install } from "./inline.js";

declare global {
  interface GlobalEventHandlersEventMap {
    "blood:unmount": CustomEvent<void>;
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

install({ ...runtime });

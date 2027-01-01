import * as runtime from "./index.js";
import type { BloodRuntime, BloodPhase, BloodError, BloodIsland, TestReport } from "./index.js";
import { install } from "./inline.js";

declare global {
  interface GlobalEventHandlersEventMap {
    "blood:unmount": CustomEvent<void>;
    "blood:mount": CustomEvent<BloodIsland>;
    "blood:progress": CustomEvent<BloodPhase>;
    "blood:result": CustomEvent<string | TestReport>;
    "blood:error": CustomEvent<BloodError>;
  }

  interface Window {
    RunBlood: Readonly<BloodRuntime>;
  }
}

install({ ...runtime });

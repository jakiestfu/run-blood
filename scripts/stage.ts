import { cp } from "node:fs/promises";

// Keep the public build paths used by the examples and the Pages workflow.
await cp("packages/run-blood/dist", "dist", { recursive: true });

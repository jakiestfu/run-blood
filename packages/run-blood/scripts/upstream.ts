import { readFileSync } from "node:fs";

export interface Pins {
  blood: { version: string; revision: string; sha256: string; binaries: Record<string, string> };
  web: { revision: string; toolchain: string; sha256: string };
}

export const pinsFile = new URL("../upstream.json", import.meta.url);
export const pinned: Pins = JSON.parse(readFileSync(pinsFile, "utf8"));

export function archiveURL(repo: "blood" | "blood-web", revision: string) {
  return `https://codeload.github.com/anomalyco/${repo}/tar.gz/${revision}`;
}

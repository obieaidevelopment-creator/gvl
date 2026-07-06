#!/usr/bin/env node
// G0 in one command: run BOTH vitest suites (backend + frontend). Non-zero exit if
// either fails, so a single `npm run validate` is the G0 gate (no two re-typed paths).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const suites = [
  { name: "backend", cwd: join(root, "forge", "gvl-command-center") },
  { name: "frontend", cwd: join(root, "forge", "gvl-command-center", "static", "command-center") },
];

const failed = [];
for (const s of suites) {
  console.log(`\n=== G0: ${s.name} suite — ${s.cwd} ===`);
  const r = spawnSync("npm test -- --run", { cwd: s.cwd, stdio: "inherit", shell: true });
  if (r.status !== 0) failed.push(`${s.name} (exit ${r.status})`);
}

if (failed.length) {
  console.error(`\nG0 FAIL: ${failed.join(", ")}`);
  process.exit(1);
}
console.log("\nG0 PASS: both suites green");

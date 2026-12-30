import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const mode = process.argv[2] === "setup" ? "setup" : "main";
const lockDir = "node_modules/.e2e-build-lock";
const clientId = "test-client-id.apps.googleusercontent.com";

async function withLock(fn) {
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch {
      await sleep(200);
    }
  }
  try {
    await fn();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

function run(command, env) {
  const result = spawnSync(command, {
    shell: true,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

await withLock(async () => {
  if (mode === "setup") {
    run("npx vite build --outDir dist-setup", { VITE_GOOGLE_CLIENT_ID: "" });
    return;
  }
  run("npx tsc --noEmit && npx vite build --outDir dist", { VITE_GOOGLE_CLIENT_ID: clientId });
});

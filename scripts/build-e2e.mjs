import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const requested = process.argv[2];
const mode = requested === "setup" || requested === "unlocked" ? requested : "main";
const lockDir = "node_modules/.e2e-build-lock";
const clientId = "test-client-id.apps.googleusercontent.com";
const jobsRootId = "jobs-root";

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
  if (mode === "unlocked") {
    run("npx tsc --noEmit && npx vite build --outDir dist-unlocked", {
      VITE_GOOGLE_CLIENT_ID: clientId,
      VITE_JOBS_ROOT_ID: "",
    });
    return;
  }
  run("npx tsc --noEmit && npx vite build --outDir dist-e2e", {
    VITE_GOOGLE_CLIENT_ID: clientId,
    VITE_JOBS_ROOT_ID: jobsRootId,
  });
});

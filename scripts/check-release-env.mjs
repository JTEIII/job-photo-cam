import { loadEnv } from "vite";

const fileEnv = loadEnv("production", process.cwd(), "");

function read(name) {
  return (process.env[name] || fileEnv[name] || "").trim();
}

const missing = [];
if (!read("VITE_GOOGLE_CLIENT_ID")) missing.push("VITE_GOOGLE_CLIENT_ID");
if (!read("VITE_JOBS_ROOT_ID")) missing.push("VITE_JOBS_ROOT_ID");

if (missing.length > 0) {
  console.error(
    `Release build needs ${missing.join(" and ")}. Set ${missing.length === 1 ? "it" : "them"} in the environment or GitHub repo variables. Do not commit real values.`,
  );
  process.exit(1);
}

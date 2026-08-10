import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const platformArg = args.find((a) => a.startsWith("--platform="))?.split("=")[1];
const tokenArg = args.find((a) => a.startsWith("--token="))?.split("=")[1];
const checkOnly = args.includes("--check-only");

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    stdio: "inherit",
    shell: process.platform === "win32",
    ...options,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!checkOnly && platformArg !== "vercel" && platformArg !== "netlify") {
  console.error('Usage: node scripts/deploy.mjs --platform=vercel|netlify [--token=TOKEN] [--check-only]');
  process.exit(1);
}

console.log("[deploy] running preflight...");
run("npm", ["run", "preflight"]);

if (checkOnly) {
  console.log("[deploy] preflight passed; deployment command was not run.");
  process.exit(0);
}

const env = { ...process.env };
if (platformArg === "vercel") {
  if (tokenArg) env.VERCEL_TOKEN = tokenArg;
  console.log("[deploy] deploying to Vercel...");
  run("npx", ["--yes", "vercel@latest", "deploy", "--prod", "--yes"], { env });
} else {
  if (tokenArg) env.NETLIFY_AUTH_TOKEN = tokenArg;
  console.log("[deploy] deploying to Netlify...");
  run("npx", ["--yes", "netlify-cli@latest", "deploy", "--prod"], { env });
}

console.log("[deploy] done.");

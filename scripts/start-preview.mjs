import { spawn } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = Number(process.env.PREVIEW_PORT || 5173);
const child = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "preview", "--port", String(port), "--strictPort"],
  {
    cwd: root,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }
);
child.unref();
console.log(`preview detached pid=${child.pid}`);

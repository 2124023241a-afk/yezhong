import { spawn } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.SMOKE_PORT || 5180);
const BASE_URL = `http://127.0.0.1:${PORT}`;

process.env.CREEM_API_KEY ||= "smoke-test-key";
process.env.CREEM_PRODUCT_IDS ||= "smoke-prod";
process.env.CREEM_TOKEN_PRODUCT_IDS ||= "smoke-token";
process.env.PORT ||= String(PORT);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE_URL}/api/license`, { method: "POST" });
      if (res.status) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("server did not start");
}

const server = spawn(process.execPath, ["server.cjs"], {
  cwd: ROOT,
  stdio: "ignore",
  windowsHide: true,
});

try {
  await waitForServer();
  const license = await fetch(`${BASE_URL}/api/license`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "bad", key: "x" }),
  });
  const licenseJson = await license.json();
  if (license.status !== 400 || licenseJson.error !== "Unsupported action") {
    throw new Error(`unexpected license response: ${license.status} ${JSON.stringify(licenseJson)}`);
  }

  const metadata = await fetch(`${BASE_URL}/api/metadata`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const metadataJson = await metadata.json();
  if (metadata.status !== 200 || metadataJson.disabled !== true) {
    throw new Error(`unexpected metadata response: ${metadata.status} ${JSON.stringify(metadataJson)}`);
  }

  const sharedFiles = await fetch(`${BASE_URL}/api/shared-files`);
  const sharedFilesJson = await sharedFiles.json();
  if (sharedFiles.status !== 200 || sharedFilesJson.disabled !== true) {
    throw new Error(`unexpected shared-files response: ${sharedFiles.status} ${JSON.stringify(sharedFilesJson)}`);
  }
  const sharedFilesPost = await fetch(`${BASE_URL}/api/shared-files`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const sharedFilesPostJson = await sharedFilesPost.json();
  if (sharedFilesPost.status !== 200 || sharedFilesPostJson.disabled !== true) {
    throw new Error(`unexpected shared-files POST response: ${sharedFilesPost.status} ${JSON.stringify(sharedFilesPostJson)}`);
  }

  console.log(
    JSON.stringify({
      passed: true,
      licenseStatus: license.status,
      metadataStatus: metadata.status,
      sharedFilesStatus: sharedFiles.status,
      sharedFilesPostStatus: sharedFilesPost.status,
    })
  );
} finally {
  server.kill();
}

import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Board (industry workspace) E2E smoke test: construction / care / logistics / retail.
// Verifies each workspace renders its header and primary content without errors.

const ROOT = resolve(import.meta.dirname, "..");
const DEV_PORT = 4300 + Math.floor(Math.random() * 90);
const DEBUG_PORT = 9300 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${DEV_PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BOARDS = [
  { hash: "construction", name: "建設", expect: ["工事", "現場"] },
  { hash: "care", name: "介護", expect: ["利用者", "ケア"] },
  { hash: "logistics", name: "物流", expect: ["運行", "車両"] },
  { hash: "retail", name: "小売", expect: ["経費", "売上"] },
];

function findBrowser() {
  const c = [
    process.env.E2E_BROWSER_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  return c.find((x) => existsSync(x)) || "msedge";
}

async function waitForJson(url, attempts = 80) {
  for (let i = 0; i < attempts; i++) {
    try { const r = await fetch(url); if (r.ok) return r; } catch {}
    await sleep(250);
  }
  throw new Error(`timeout ${url}`);
}

async function connectCdp() {
  await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  const list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
  const page = list.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params }));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  await send("Runtime.enable");
  await send("Page.enable");
  return { ws, send };
}

async function evaluate(send, expression, awaitPromise = false) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "eval failed");
  const raw = r.result.value;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

async function waitForBoard(send, expectedWords) {
  for (let i = 0; i < 30; i++) {
    const ready = await evaluate(
      send,
      `(() => {
        const header = document.querySelector(".cons-header, .cons-workspace");
        const text = document.body.innerText || "";
        return JSON.stringify({
          ready: !!header && ${JSON.stringify(expectedWords)}.some((word) => text.includes(word))
        });
      })()`
    );
    if (ready.ready) return;
    await sleep(500);
  }
}

async function main() {
  const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(DEV_PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore", windowsHide: true });
  const profileDir = mkdtempSync(join(tmpdir(), "e2e-boards-"));
  const edge = spawn(findBrowser(), ["--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profileDir}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  let failures = 0;
  try {
    await waitForJson(`${BASE}/`);
    const { ws, send } = await connectCdp();
    await send("Page.navigate", { url: `${BASE}/#/` });
    await sleep(3000);
    for (const board of BOARDS) {
      await evaluate(send, `(() => { window.location.hash = "#/${board.hash}"; return JSON.stringify({ ok: true }); })()`);
      await waitForBoard(send, board.expect);
      const res = await evaluate(send, `(() => {
        const header = document.querySelector(".cons-header, .cons-workspace");
        const text = (document.body.innerText || "").replace(/\\s+/g, " ").slice(0, 600);
        const errors = Array.from(document.querySelectorAll(".error-boundary, [data-error]")).length;
        return JSON.stringify({ header: !!header, text, errors });
      })()`);
      const matched = board.expect.some((w) => res.text.includes(w));
      const ok = res.header && matched && res.errors === 0;
      if (!ok) failures++;
      console.log(`${ok ? "PASS" : "FAIL"} ${board.hash} (${board.name}) header=${res.header} matched=${matched} errors=${res.errors}`);
      if (!ok) console.log("   text:", res.text.slice(0, 160));
    }
    ws.close();
  } catch (e) {
    console.error("FAILED:", e.message);
    process.exitCode = 1;
  } finally {
    server.kill();
    edge.kill();
    try { execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    rmSync(profileDir, { recursive: true, force: true });
  }
  if (failures) { console.error(`${failures} board(s) failed`); process.exit(1); }
  console.log("All boards rendered OK.");
}

main().catch((e) => { console.error(e); process.exit(1); });

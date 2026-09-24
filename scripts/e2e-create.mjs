import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_CREATE_PORT || 4183);
const DEBUG_PORT = Number(process.env.E2E_CREATE_DEBUG_PORT || 9231);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  const candidates = [
    process.env.E2E_BROWSER_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "msedge";
}

async function waitForJson(url, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function connectCdp() {
  let lastError = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await connectCdpOnce();
    } catch (error) {
      lastError = error;
      await sleep(300);
    }
  }
  throw lastError || new Error("connectCdp failed");
}

async function connectCdpOnce() {
  await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  let list = [];
  for (let i = 0; i < 40; i++) {
    list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
    if (list.length) break;
    await sleep(250);
  }
  const viable = list.filter((target) => target.type === "page" && target.webSocketDebuggerUrl);
  const page =
    viable.find((target) => target.url === "about:blank") || viable[0];
  if (!page) throw new Error("no page target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      try {
        ws.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const item = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) item.reject(new Error(msg.error.message));
    else item.resolve(msg.result);
  };
  ws.onclose = () => {
    for (const item of pending.values()) item.reject(new Error("debugger target closed"));
    pending.clear();
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  await send("Runtime.enable");
  await send("Page.enable");
  return { ws, send };
}

async function evaluate(send, expression) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || "evaluation failed");
  return res.result.value;
}

async function waitFor(send, expression, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    const ready = await evaluate(send, expression);
    if (ready) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${expression}`);
}

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-e2e-create-"));
  const browserPath = findBrowser();
  const edge = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true }
  );

  try {
    await waitForJson(`${BASE_URL}/`);
    const { ws, send } = await connectCdp();
    await send("Page.navigate", { url: `${BASE_URL}/#/create` });
    await waitFor(send, `!!document.querySelector(".create-workspace")`);
    await waitFor(send, `document.querySelectorAll(".create-draft-select option").length >= 1`);
    await waitFor(send, `!!document.querySelector(".create-preview")`);

    const draftSelect = await evaluate(send, `document.querySelectorAll(".create-draft-select option").length`);
    const preview = await evaluate(send, `!!document.querySelector(".create-preview")`);
    if (draftSelect < 1 || !preview) throw new Error("creator workspace did not render");
    const toolbar = JSON.parse(
      await evaluate(
        send,
        `JSON.stringify({
          primary: document.querySelectorAll(".create-toolbar-primary > button").length,
          hasMore: !!document.querySelector(".create-more-menu")
        })`
      )
    );

    await evaluate(
      send,
      `(() => {
        const input = document.querySelector(".create-field input");
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, "株式会社サンプル商事");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return "ok";
      })()`
    );
    await evaluate(
      send,
      `(() => {
        const inputs = document.querySelectorAll(".create-field input");
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(inputs[1], "株式会社サンプルクライアント");
        inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
        document.querySelector(".create-client-row .btn-secondary").click();
        return "ok";
      })()`
    );
    await evaluate(
      send,
      `(() => {
        const inputs = document.querySelectorAll(".create-field input");
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(inputs[4], "2026-08-17");
        inputs[4].dispatchEvent(new Event("input", { bubbles: true }));
        const select = [...document.querySelectorAll(".create-field select")].find((el) =>
          [...el.options].some((option) => option.value === "end_next_month")
        );
        select.value = "end_next_month";
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return "ok";
      })()`
    );
    await evaluate(
      send,
      `[...document.querySelectorAll(".create-form button")].find((button) => button.textContent.includes("行を追加")).click()`
    );
    await waitFor(send, `document.querySelectorAll(".create-row:not(.head)").length === 2`);
    await sleep(700);

    const stored = await evaluate(
      send,
      `(() => {
        const raw = localStorage.getItem("ft-invoice-drafts-v1") || "[]";
        const drafts = JSON.parse(raw);
        return JSON.stringify({
          count: drafts.length,
          issuer: drafts[0]?.draft?.issuer || "",
          rows: drafts[0]?.draft?.rows?.length || 0,
          dueDate: drafts[0]?.draft?.dueDate || "",
          clients: (JSON.parse(localStorage.getItem("ft-invoice-clients-v1") || "[]")).length,
          error: document.body.innerText.includes("エラーが発生") || document.body.innerText.includes("Something went wrong")
        });
      })()`
    );
    const parsed = typeof stored === "string" ? JSON.parse(stored) : stored;
    const passed =
      parsed.count >= 1 &&
      parsed.issuer === "株式会社サンプル商事" &&
      parsed.rows === 2 &&
      parsed.dueDate === "2026-09-30" &&
      parsed.clients >= 1 &&
      toolbar.primary <= 3 &&
      toolbar.hasMore === true &&
      parsed.error === false;
    console.log(JSON.stringify({ passed, draftSelect, preview, toolbar, parsed }, null, 2));
    if (!passed) process.exitCode = 1;
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
  } finally {
    server.kill();
    edge.kill();
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(200);
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

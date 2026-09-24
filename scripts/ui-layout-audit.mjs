import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.UI_AUDIT_PORT || 4199);
const DEBUG_PORT = Number(process.env.UI_AUDIT_DEBUG_PORT || 9229);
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
  await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  let list = [];
  for (let i = 0; i < 40; i++) {
    list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
    if (list.length) break;
    await sleep(250);
  }
  const page =
    list.find((target) => target.type === "page" && target.url === "about:blank") ||
    list.find((target) => target.type === "page");
  if (!page) throw new Error("no page target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const item = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) item.reject(new Error(msg.error.message));
    else item.resolve(msg.result);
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
  const raw = res.result.value;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

async function waitFor(send, selector) {
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(send, `JSON.stringify({ ready: !!document.querySelector(${JSON.stringify(selector)}) })`);
    if (ready.ready) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${selector}`);
}

const AUDIT_JS = `(() => {
  const issues = [];
  const small = [];
  const all = Array.from(document.querySelectorAll("body *"));
  const overflow = document.documentElement.scrollWidth - window.innerWidth;

  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.overflowX === "auto" || cs.overflowX === "scroll" || cs.overflowX === "clip") continue;
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
      const text = (el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 70);
      if (text) {
        issues.push({ type: "text-clip", tag: el.tagName, cls: String(el.className || "").slice(0, 90), text, client: el.clientWidth, scroll: el.scrollWidth });
      }
    }
    const size = parseFloat(cs.fontSize);
    if (size > 0 && size < 11 && (el.textContent || "").trim()) {
      small.push({ tag: el.tagName, cls: String(el.className || "").slice(0, 90), size });
    }
  }

  const cs = getComputedStyle(document.documentElement);
  const vars = ["--text", "--text-muted", "--bg", "--surface", "--surface-2", "--accent", "--accent-soft", "--on-accent-soft"];
  const tokens = {};
  for (const v of vars) tokens[v] = cs.getPropertyValue(v).trim();

  const parseColor = (v) => {
    v = String(v || "").trim();
    if (v.startsWith("#")) {
      let hex = v.slice(1);
      if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
      return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) };
    }
    const m = v.match(/rgba?\\(([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)/);
    if (m) return { r: +m[1], g: +m[2], b: +m[3] };
    return null;
  };
  const lum = (c) => {
    const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => {
    const ca = parseColor(tokens[a]);
    const cb = parseColor(tokens[b]);
    if (!ca || !cb) return null;
    const l1 = lum(ca), l2 = lum(cb);
    return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
  };
  const contrast = [
    ["--text", "--bg"], ["--text-muted", "--bg"], ["--text-muted", "--surface"],
    ["--on-accent-soft", "--bg"], ["--text", "--surface"]
  ].map(([a, b]) => ({ pair: a + "/" + b, ratio: ratio(a, b) }));

  return JSON.stringify({
    overflow,
    issues: issues.slice(0, 60),
    small: small.slice(0, 25),
    contrast,
    tokens
  });
})()`;

const PAGES = [
  { name: "home", route: "/", selector: ".app", width: 1440, height: 1000 },
  { name: "pricing", route: "/#/pricing", selector: ".pricing-page", width: 1440, height: 1000 },
  { name: "invoice", route: "/#/invoice", selector: ".invoice-workspace", width: 1440, height: 1000 },
  { name: "tool-ocr", route: "/#/tool/ocr", selector: ".tool-page", width: 1440, height: 1000 },
  { name: "legal", route: "/#/legal", selector: ".legal-page", width: 1440, height: 1000 },
  { name: "pricing-mobile", route: "/#/pricing", selector: ".pricing-page", width: 390, height: 844 },
  { name: "invoice-mobile", route: "/#/invoice", selector: ".invoice-workspace", width: 390, height: 844 },
];

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-ui-layout-"));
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
    const report = {};
    for (const page of PAGES) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: page.width,
        height: page.height,
        deviceScaleFactor: 1,
        mobile: page.width < 600,
      });
      await send("Page.navigate", { url: `${BASE_URL}${page.route}` });
      await waitFor(send, page.selector);
      await sleep(400);
      report[page.name] = await evaluate(send, AUDIT_JS);
    }
    console.log(JSON.stringify(report, null, 2));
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
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Audits the static SEO landing pages in dist/seo/ (built output) for layout
// regressions that the React-route audit in ui-layout-deep.mjs never touches.
// Requires a fresh `npm run build` first; it serves dist/ via vite preview.
const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.SEO_AUDIT_PORT || 4199);
const DEBUG_PORT = Number(process.env.SEO_AUDIT_DEBUG_PORT || 9229);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SEO_DIR = join(ROOT, "dist", "seo");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

async function waitForLoad(send, timeoutAttempts = 40) {
  for (let i = 0; i < timeoutAttempts; i++) {
    const state = await evaluate(send, `document.readyState`);
    if (state === "complete") return;
    await sleep(200);
  }
}

const AUDIT_JS = `(() => {
  const vw = window.innerWidth;
  const visible = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const issues = [];

  const h1 = document.querySelector("h1");
  if (!h1) issues.push("missing h1");
  else if (!visible(h1)) issues.push("h1 not visible");

  const cta = document.querySelector(".cta");
  if (!cta) issues.push("missing .cta");
  else if (!visible(cta)) issues.push(".cta not visible");

  const footer = document.querySelector("footer");
  if (!footer) issues.push("missing footer");
  else if (!visible(footer)) issues.push("footer not visible");

  const title = (document.title || "").trim();
  if (title.length < 8) issues.push("suspiciously short document.title");
  if (/^%[A-Z_]+%$/.test(title) || title.includes("%SITE_URL%")) issues.push("uninjected placeholder in title");

  const overflow = document.documentElement.scrollWidth - vw;
  const culprits = overflow > 1
    ? Array.from(document.querySelectorAll("body *"))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return visible(el) && (r.left < -1 || r.right > vw + 1);
        })
        .slice(0, 8)
        .map((el) => ({
          tag: el.tagName,
          cls: String(el.className || "").slice(0, 60),
          left: Math.round(el.getBoundingClientRect().left),
          right: Math.round(el.getBoundingClientRect().right),
          text: (el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 50),
        }))
    : [];

  return JSON.stringify({ overflow, title, issues, culprits });
})()`;

async function main() {
  if (!existsSync(SEO_DIR)) {
    console.error("[seo-audit] dist/seo not found. Run `npm run build` first.");
    process.exit(1);
  }
  const pages = readdirSync(SEO_DIR).filter((file) => file.endsWith(".html")).sort();
  if (!pages.length) {
    console.error("[seo-audit] no SEO pages found in dist/seo");
    process.exit(1);
  }

  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-seo-audit-"));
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

  const viewports = [
    { name: "desktop", width: 1440, height: 900, mobile: false },
    { name: "mobile", width: 390, height: 844, mobile: true },
  ];

  try {
    await waitForJson(`${BASE_URL}/`);
    const { ws, send } = await connectCdp();
    const failures = [];

    for (const viewport of viewports) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: viewport.mobile,
      });
      for (const file of pages) {
        await send("Page.navigate", { url: `${BASE_URL}/seo/${file}` });
        await waitForLoad(send);
        await sleep(200);
        const report = await evaluate(send, AUDIT_JS);
        const problems = [...report.issues];
        if (report.overflow > 1) problems.push(`horizontal overflow ${report.overflow}px`);
        if (problems.length) {
          failures.push({ file, viewport: viewport.name, problems, culprits: report.culprits });
        }
      }
    }

    ws.close();
    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));

    if (failures.length) {
      console.error(`[seo-audit] FAIL (${failures.length}):`);
      for (const failure of failures) {
        console.error(`- ${failure.file} [${failure.viewport}]: ${failure.problems.join("; ")}`);
        for (const culprit of failure.culprits) {
          console.error(`    ${culprit.tag}.${culprit.cls} left=${culprit.left} right=${culprit.right} "${culprit.text}"`);
        }
      }
      process.exit(1);
    }
    console.log(`[seo-audit] OK: ${pages.length} SEO pages x ${viewports.length} viewports`);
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

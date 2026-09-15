import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Generates the PWA PNG icons (inkan-style vermilion seal with 業) in headless
// Edge — no design tools or image libraries required. Run: node scripts/generate-icons.mjs

const ROOT = resolve(import.meta.dirname, "..");
const DEBUG_PORT = Number(process.env.ICON_DEBUG_PORT || 9250);
const OUT_DIR = join(ROOT, "public", "icons");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function drawExpression(size) {
  return `(function(){
    const s = ${size};
    const c = document.createElement("canvas");
    c.width = s; c.height = s;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#9d2b20";
    ctx.fillRect(0, 0, s, s);
    const m = Math.round(s * 0.055);
    ctx.strokeStyle = "rgba(255,255,255,0.32)";
    ctx.lineWidth = Math.max(2, Math.round(s * 0.028));
    const r = Math.round(s * 0.05);
    ctx.beginPath();
    ctx.moveTo(m + r, m);
    ctx.arcTo(s - m, m, s - m, s - m, r);
    ctx.arcTo(s - m, s - m, m, s - m, r);
    ctx.arcTo(m, s - m, m, m, r);
    ctx.arcTo(m, m, s - m, m, r);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 " + Math.round(s * 0.55) + "px 'Yu Mincho','Hiragino Mincho ProN','MS PMincho',serif";
    ctx.fillText("業", s / 2, s / 2 + Math.round(s * 0.025));
    return c.toDataURL("image/png");
  })()`;
}

function findBrowser() {
  const c = [
    process.env.E2E_BROWSER_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  return c.find((x) => x, null) || "msedge";
}

async function main() {
  const profileDir = mkdtempSync(join(tmpdir(), "icon-gen-"));
  const edge = spawn(findBrowser(), ["--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profileDir}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  try {
    let ok = false;
    for (let i = 0; i < 60 && !ok; i++) {
      try { const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`); ok = r.ok; } catch {}
      if (!ok) await sleep(250);
    }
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
    for (const size of [192, 512]) {
      const r = await send("Runtime.evaluate", { expression: drawExpression(size), returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "draw failed");
      const base64 = String(r.result.value).split(",")[1];
      writeFileSync(join(OUT_DIR, `icon-${size}.png`), Buffer.from(base64, "base64"));
      console.log(`generated icon-${size}.png`);
    }
    ws.close();
  } finally {
    edge.kill();
    try { execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

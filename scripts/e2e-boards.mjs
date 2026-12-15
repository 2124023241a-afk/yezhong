import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, writeFileSync } from "node:fs";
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

// Vite compiles the module graph on the first request, which can exceed a fixed
// delay on a cold start and leave the hash change racing a blank page.
async function waitForAppShell(send) {
  for (let i = 0; i < 80; i++) {
    const mounted = await evaluate(
      send,
      `(() => JSON.stringify({ mounted: !!document.querySelector("#root > *") }))()`
    );
    if (mounted.mounted) return true;
    await sleep(500);
  }
  return false;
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
    if (!(await waitForAppShell(send))) throw new Error("app shell did not mount");
    await sleep(500);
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

    const backupRoundTrip = await evaluate(send, `(async () => {
      const construction = await import('/src/lib/construction/storage.ts');
      const care = await import('/src/lib/care/storage.ts');
      const retail = await import('/src/lib/retail/storage.ts');
      const backup = await import('/src/lib/backupAll.ts');
      const crypto = await import('/src/lib/invoice/backupCrypto.ts');
      const password = 'e2e-backup-password';
      const stamp = Date.now();
      const cost = { id: 'cost-' + stamp, projectId: 'project-1', vendor: '材料店', date: '2026-10-19', amount: 12000, category: 'material', invoiceNumber: '', registrationNumber: '', taxRate: '10', note: '', createdAt: stamp };
      const billing = { id: 'billing-' + stamp, month: '2026-10', issuer: '介護事業所', date: '2026-10-19', category: 'billing', documentNumber: '', registrationNumber: '', note: '', createdAt: stamp };
      const revenue = { id: 'revenue-' + stamp, date: '2026-10-19', amount: 34000, customer: '来店客', note: '', createdAt: stamp };
      await construction.saveCostsAsync([cost]);
      await care.saveBillingDocumentsAsync([billing]);
      await retail.saveRevenuesAsync([revenue]);

      const collected = await backup.collectAllBackup({ includeSourceDocuments: false });
      const apiSnapshot = await backup.collectAllBackup({ includeSourceDocuments: false, includeExtendedBoardData: false });
      const base = {
        exportedAt: new Date().toISOString(),
        invoice: { items: [], batches: [], clients: [], templates: [], corrections: [], issuerMaster: [], customCategories: {} },
        construction: { projects: [], photos: [], logs: [], phases: [], inspections: [] },
        care: { clients: [], records: [], checks: [] },
        logistics: { vehicles: [], trips: [] },
        retail: { expenses: [] },
      };
      const encryptedV2 = await crypto.encryptBackupJson(JSON.stringify({ ...base, version: 2 }), password);
      await backup.restoreAllFromPayload(encryptedV2, password);
      const keptAfterV2 = {
        costs: (await construction.loadCostsAsync()).map((row) => row.id),
        billingDocuments: (await care.loadBillingDocumentsAsync()).map((row) => row.id),
        revenues: (await retail.loadRevenuesAsync()).map((row) => row.id),
      };

      const encryptedV3Empty = await crypto.encryptBackupJson(JSON.stringify({
        ...base,
        version: 3,
        construction: { ...base.construction, costs: [] },
        care: { ...base.care, billingDocuments: [] },
        retail: { ...base.retail, revenues: [] },
      }), password);
      await backup.restoreAllFromPayload(encryptedV3Empty, password);
      const clearedByV3 = {
        costs: (await construction.loadCostsAsync()).length,
        billingDocuments: (await care.loadBillingDocumentsAsync()).length,
        revenues: (await retail.loadRevenuesAsync()).length,
      };

      const encryptedV3 = await crypto.encryptBackupJson(JSON.stringify({
        ...base,
        version: 3,
        construction: { ...base.construction, costs: [cost] },
        care: { ...base.care, billingDocuments: [billing] },
        retail: { ...base.retail, revenues: [revenue] },
      }), password);
      await backup.restoreAllFromPayload(encryptedV3, password);
      const restoredFromV3 = {
        costs: (await construction.loadCostsAsync()).map((row) => row.id),
        billingDocuments: (await care.loadBillingDocumentsAsync()).map((row) => row.id),
        revenues: (await retail.loadRevenuesAsync()).map((row) => row.id),
      };

      return JSON.stringify({
        collectedVersion: collected.version,
        collected: {
          costs: collected.construction.costs?.map((row) => row.id),
          billingDocuments: collected.care.billingDocuments?.map((row) => row.id),
          revenues: collected.retail.revenues?.map((row) => row.id),
        },
        apiExtendedFields: {
          costs: 'costs' in apiSnapshot.construction,
          billingDocuments: 'billingDocuments' in apiSnapshot.care,
          revenues: 'revenues' in apiSnapshot.retail,
        },
        keptAfterV2,
        clearedByV3,
        restoredFromV3,
        ids: { cost: cost.id, billing: billing.id, revenue: revenue.id },
      });
    })()`, true);

    const expectedIds = [backupRoundTrip.ids.cost];
    const expectedBillingIds = [backupRoundTrip.ids.billing];
    const expectedRevenueIds = [backupRoundTrip.ids.revenue];
    if (backupRoundTrip.collectedVersion !== 3) throw new Error("all-board backup still uses an older schema");
    if (JSON.stringify(backupRoundTrip.collected.costs) !== JSON.stringify(expectedIds)) throw new Error("construction costs are missing from the all-board backup");
    if (JSON.stringify(backupRoundTrip.collected.billingDocuments) !== JSON.stringify(expectedBillingIds)) throw new Error("care billing documents are missing from the all-board backup");
    if (JSON.stringify(backupRoundTrip.collected.revenues) !== JSON.stringify(expectedRevenueIds)) throw new Error("retail revenues are missing from the all-board backup");
    if (Object.values(backupRoundTrip.apiExtendedFields).some(Boolean)) throw new Error("API sync unexpectedly includes extended board data");
    if (JSON.stringify(backupRoundTrip.keptAfterV2.costs) !== JSON.stringify(expectedIds)) throw new Error("v2 restore cleared construction costs");
    if (JSON.stringify(backupRoundTrip.keptAfterV2.billingDocuments) !== JSON.stringify(expectedBillingIds)) throw new Error("v2 restore cleared care billing documents");
    if (JSON.stringify(backupRoundTrip.keptAfterV2.revenues) !== JSON.stringify(expectedRevenueIds)) throw new Error("v2 restore cleared retail revenues");
    if (Object.values(backupRoundTrip.clearedByV3).some((length) => length !== 0)) throw new Error("v3 restore did not clear explicit empty arrays");
    if (JSON.stringify(backupRoundTrip.restoredFromV3.costs) !== JSON.stringify(expectedIds)) throw new Error("v3 restore lost construction costs");
    if (JSON.stringify(backupRoundTrip.restoredFromV3.billingDocuments) !== JSON.stringify(expectedBillingIds)) throw new Error("v3 restore lost care billing documents");
    if (JSON.stringify(backupRoundTrip.restoredFromV3.revenues) !== JSON.stringify(expectedRevenueIds)) throw new Error("v3 restore lost retail revenues");
    console.log("PASS all-board backup extended data round-trip");

    await evaluate(send, `(() => {
      const originalTransaction = IDBDatabase.prototype.transaction;
      let failNextWrite = true;
      IDBDatabase.prototype.transaction = function (...args) {
        if (failNextWrite && args[1] === "readwrite") {
          failNextWrite = false;
          throw new DOMException("Simulated storage failure", "QuotaExceededError");
        }
        return originalTransaction.apply(this, args);
      };
      return JSON.stringify({ ready: true });
    })()`);

    await evaluate(send, `(() => {
      const button = Array.from(document.querySelectorAll("button")).find((item) => item.innerText.includes("経費を記録"));
      if (!button) throw new Error("retail add-expense button not found");
      button.click();
      return JSON.stringify({ opened: true });
    })()`);
    await evaluate(send, `(() => {
      const input = document.querySelector('.cons-form input[type="number"]');
      if (!input) throw new Error("retail amount input not found");
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "1200");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const button = Array.from(document.querySelectorAll("button")).find((item) => item.innerText.trim() === "保存");
      if (!button) throw new Error("retail save button not found");
      button.click();
      return JSON.stringify({ submitted: true });
    })()`);

    let failureVisible = false;
    for (let i = 0; i < 30; i++) {
      failureVisible = await evaluate(send, `(() => JSON.stringify({
        visible: (document.body.innerText || "").includes("保存できませんでした") &&
          Array.from(document.querySelectorAll("button")).some((item) => item.innerText.includes("再試行")) &&
          !Array.from(document.querySelectorAll(".toast-success")).some((item) => item.innerText.includes("保存しました"))
      }))()`);
      if (failureVisible.visible) break;
      await sleep(100);
    }
    if (!failureVisible.visible) throw new Error("retail save failure did not expose a retry action");

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const mobileLayout = await evaluate(send, `(() => JSON.stringify({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth
    }))()`);
    if (mobileLayout.scrollWidth > mobileLayout.width) throw new Error("retail save error state overflows the mobile viewport");
    if (process.env.E2E_BOARD_SAVE_SCREENSHOT) {
      const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      writeFileSync(process.env.E2E_BOARD_SAVE_SCREENSHOT, Buffer.from(screenshot.data, "base64"));
    }
    await send("Emulation.clearDeviceMetricsOverride");

    await evaluate(send, `(() => {
      const button = Array.from(document.querySelectorAll("button")).find((item) => item.innerText.includes("再試行"));
      if (!button) throw new Error("retail retry button not found");
      button.click();
      return JSON.stringify({ retried: true });
    })()`);

    let retrySucceeded = false;
    for (let i = 0; i < 30; i++) {
      retrySucceeded = await evaluate(send, `(() => JSON.stringify({
        visible: !!document.querySelector('[data-persist-status="saved"]')
      }))()`);
      if (retrySucceeded.visible) break;
      await sleep(100);
    }
    if (!retrySucceeded.visible) throw new Error("retail retry did not confirm a successful save");

    await send("Page.reload", { ignoreCache: true });
    await waitForBoard(send, ["経費", "売上"]);
    let expenseRestored = false;
    for (let i = 0; i < 30; i++) {
      expenseRestored = await evaluate(send, `(() => JSON.stringify({
        visible: (document.body.innerText || "").includes("1,200円")
      }))()`);
      if (expenseRestored.visible) break;
      await sleep(100);
    }
    if (!expenseRestored.visible) throw new Error("retail expense was not restored after retry");

    ws.close();
  } catch (e) {
    console.error("FAILED:", e.message);
    process.exitCode = 1;
  } finally {
    server.kill();
    edge.kill();
    try { execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(250);
      }
    }
  }
  if (failures) { console.error(`${failures} board(s) failed`); process.exit(1); }
  console.log("All boards rendered OK.");
}

main().catch((e) => { console.error(e); process.exit(1); });

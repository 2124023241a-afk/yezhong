import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_PORT || 4180);
const DEBUG_PORT = Number(process.env.E2E_DEBUG_PORT || 9225);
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

async function evaluate(send, expression, awaitPromise = false) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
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
  const state = await evaluate(
    send,
    `JSON.stringify({ url: location.href, text: document.body?.innerText?.slice(0, 800) || "" })`
  );
  throw new Error(`Timed out waiting for ${selector}: ${JSON.stringify(state)}`);
}

function scenarioStorage(scenario) {
  const now = new Date().toISOString();
  if (scenario === "template-copy") {
    return {
      "ft-invoice-clients-v1": [
        { id: "default", name: "テスト企業", industry: "建設業", accountingSoftware: "freee", defaultExportFormat: "freee", createdAt: now, updatedAt: now },
        { id: "client-2", name: "第二顧客", industry: "運送業", accountingSoftware: "moneyforward", defaultExportFormat: "moneyforward", createdAt: now, updatedAt: now }
      ],
      "ft-invoice-templates-v1": [
        { id: "tpl-1", name: "テスト企業 請求書", clientId: "default", createdAt: now, updatedAt: now, fingerprint: { pageWidth: 1240, pageHeight: 1754, blockCount: 6, cells: [1, 2, 3], hasStamp: true }, fieldMapping: {} }
      ],
    };
  }
  if (scenario === "trial-expired") {
    return {
      "ft-invoice-clients-v1": [
        { id: "default", name: "テスト企業", industry: "", accountingSoftware: "none", defaultExportFormat: "csv", createdAt: now, updatedAt: now }
      ],
      "ft-pro-usage": { date: "2020-01-01", count: 3, firstUse: Date.now() - 8 * 86400000 },
    };
  }
  if (scenario === "source-map") {
    return {
      "ft-invoice-clients-v1": [
        { id: "default", name: "テスト企業", industry: "", accountingSoftware: "none", defaultExportFormat: "csv", createdAt: now, updatedAt: now }
      ],
      "ft-invoice-batches-v1": [
        { id: "batch-e2e", name: "E2E", clientId: "default", status: "review", createdAt: now, updatedAt: now, itemIds: ["item-e2e"] }
      ],
      "ft-invoice-items-v1": [
        {
          id: "item-e2e",
          batchId: "batch-e2e",
          clientId: "default",
          fileName: "source-map.png",
          fileType: "pdf",
          status: "review",
          ocrText: "テスト商店\n合計 1,080",
          fields: {
            docType: "receipt",
            issuer: "テスト商店",
            invoiceNumber: "",
            issueDate: "2026-02-03",
            dueDate: "",
            subtotal: "1000",
            tax: "80",
            total: "1080",
            registrationNumber: "",
            paymentMethod: "現金",
            bankInfo: "",
            notes: "",
            receiptNumber: "",
            amount: "1080",
            taxIncluded: "税込",
            itemName: "",
            category: "",
            direction: "expense",
            taxRate: "8%"
          },
          confidence: { issuer: 92, issueDate: 90, amount: 88, total: 88 },
          previewDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5ZkAAAAASUVORK5CYII=",
          sourcePositions: {
            issuer: { x: 0.1, y: 0.1, w: 0.6, h: 0.12 },
            issueDate: { x: 0.1, y: 0.25, w: 0.45, h: 0.08 },
            amount: { x: 0.55, y: 0.7, w: 0.35, h: 0.1 },
            taxIncluded: { x: 0.55, y: 0.82, w: 0.35, h: 0.08 }
          }
        }
      ]
    };
  }
  if (scenario === "validation-gate") {
    const baseFields = {
      docType: "invoice",
      issuer: "テスト商事",
      invoiceNumber: "VG-1",
      issueDate: "2026-03-01",
      dueDate: "",
      subtotal: "1000",
      tax: "80",
      total: "1080",
      registrationNumber: "",
      paymentMethod: "",
      bankInfo: "",
      notes: "",
      receiptNumber: "",
      amount: "1080",
      taxIncluded: "税込",
      itemName: "",
      category: "",
      direction: "expense",
      taxRate: "8%"
    };
    const highConfidence = { issuer: 95, issueDate: 95, subtotal: 95, tax: 95, total: 95 };
    const item = (id, fileName, fields) => ({
      id,
      batchId: "batch-vg",
      clientId: "default",
      fileName,
      fileType: "image",
      status: "review",
      ocrText: fileName,
      fields: { ...baseFields, ...fields },
      confidence: highConfidence,
      previewDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5ZkAAAAASUVORK5CYII="
    });
    return {
      "ft-invoice-clients-v1": [
        { id: "default", name: "テスト企業", industry: "", accountingSoftware: "none", defaultExportFormat: "csv", createdAt: now, updatedAt: now }
      ],
      "ft-invoice-batches-v1": [
        { id: "batch-vg", name: "E2E検証", clientId: "default", status: "review", createdAt: now, updatedAt: now, itemIds: ["item-error", "item-warn"] }
      ],
      "ft-invoice-items-v1": [
        item("item-error", "gate-error.png", { total: "2000", amount: "2000" }),
        item("item-warn", "gate-warn.png", { dueDate: "2026-02-01" })
      ]
    };
  }
  return {};
}

async function resetSite(send, scenario) {
  await send("Page.navigate", { url: `${BASE_URL}/manifest.json` });
  await sleep(150);
  await evaluate(
    send,
    `localStorage.clear(); localStorage.setItem("e2e-scenario", ${JSON.stringify(scenario)}); localStorage.setItem("ft-app-locale", "ja")`
  );
  const storage = scenarioStorage(scenario);
  await evaluate(
    send,
    `(() => {
      const values = ${JSON.stringify(storage)};
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
      return true;
    })()`
  );
  await evaluate(
    send,
    `new Promise((resolve) => {
      const names = ["ft-invoice-ai", "ft-invoice-source-docs"];
      let remaining = names.length;
      const done = () => {
        remaining -= 1;
        if (remaining === 0) resolve(true);
      };
      for (const name of names) {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = done;
        request.onerror = done;
        request.onblocked = done;
      }
    })`,
    true
  );
  await sleep(500);
}

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-e2e-invoice-"));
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
    await send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await send("Page.navigate", { url: `${BASE_URL}/` });
    await waitFor(send, ".app");
    await resetSite(send, "template-copy");
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=1#/invoice` });
    await waitFor(send, ".invoice-template-row");
    const templateBefore = await evaluate(send, `JSON.stringify({ count: document.querySelectorAll(".invoice-template-row").length })`);
    await evaluate(send, `(() => { const select = document.querySelector(".invoice-template-copy"); select.focus(); return JSON.stringify({ ok: true }); })()`);
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 });
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await sleep(1200);
    await evaluate(
      send,
      `(() => {
        const clientSelect = document.querySelector(".invoice-client-form select");
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
        setter.call(clientSelect, "client-2");
        clientSelect.dispatchEvent(new Event("change", { bubbles: true }));
        return JSON.stringify({ ok: true });
      })()`
    );
    await sleep(900);
    const templateAfter = await evaluate(
      send,
      `JSON.stringify({
        count: document.querySelectorAll(".invoice-template-row").length,
        names: [...document.querySelectorAll(".invoice-template-name")].map((el) => el.textContent.trim())
      })`
    );

    await resetSite(send, "trial-expired");
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=2#/invoice` });
    await waitFor(send, ".invoice-client");
    const gating = await evaluate(
      send,
      `(() => {
        const client = document.querySelector(".invoice-client");
        const upload = document.querySelector(".invoice-upload");
        return JSON.stringify({
          newClientDisabled: document.querySelector(".invoice-client-new")?.disabled === true,
          clientCount: document.querySelector(".invoice-client-form select") ? document.querySelector(".invoice-client-form select").options.length : 0,
          uploadBeforeClient: !!(upload && client && (upload.compareDocumentPosition(client) & Node.DOCUMENT_POSITION_FOLLOWING)),
          clientCollapsible: client?.tagName === "DETAILS",
          emptyPanelsHidden: !document.querySelector(".invoice-review") &&
            !document.querySelector(".invoice-templates") &&
            !document.querySelector(".invoice-export") &&
            !document.querySelector(".invoice-ledger") &&
            !document.querySelector(".invoice-compliance"),
          quicknavCount: document.querySelectorAll(".invoice-quicknav button").length
        });
      })()`
    );

    await resetSite(send, "source-map");
    // 操作者（入力者）を設定しておき、監査イベントに記録されることを確認する。
    await evaluate(
      send,
      `localStorage.setItem("ft-invoice-operator", JSON.stringify({ name: "経理 太郎", department: "経理部", role: "admin", updatedAt: new Date().toISOString() }))`
    );
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3#/invoice` });
    await waitFor(send, '.invoice-source-map[aria-label="画像をクリックすると該当項目へ移動します"]');
    const operatorChip = await evaluate(
      send,
      `JSON.stringify({ text: document.querySelector(".invoice-operator-chip")?.textContent?.trim() || "" })`
    );
    const sourceMapFocus = await evaluate(
      send,
      `(async () => {
        const field = document.querySelector('[data-invoice-field="amount"]');
        field?.querySelector("input, select")?.focus();
        await new Promise((resolve) => setTimeout(resolve, 120));
        return JSON.stringify({
          active: field?.classList.contains("source-active") || false,
          coverage: document.querySelector(".invoice-source-coverage")?.textContent?.trim() || ""
        });
      })()`,
      true
    );
    const sourceMapClick = await evaluate(
      send,
      `(async () => {
        const map = document.querySelector(".invoice-source-map");
        const box = document.querySelector('.invoice-source-box[data-source-field="amount"]');
        if (!map || !box) return JSON.stringify({ clicked: false, focused: false });
        const rect = box.getBoundingClientRect();
        map.dispatchEvent(new MouseEvent("click", {
          bubbles: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2
        }));
        await new Promise((resolve) => setTimeout(resolve, 120));
        const field = document.querySelector('[data-invoice-field="amount"]');
        return JSON.stringify({
          clicked: box.classList.contains("active"),
          focused: field?.contains(document.activeElement) || false
        });
      })()`,
      true
    );
    const sourceMapToggle = await evaluate(
      send,
      `(async () => {
        const toggle = document.querySelector(".invoice-source-toggle");
        if (!toggle) return JSON.stringify({ exists: false, hidden: false, visibleAgain: false });
        toggle.click();
        await new Promise((resolve) => setTimeout(resolve, 80));
        const hidden = document.querySelectorAll(".invoice-source-box").length === 0;
        toggle.click();
        await new Promise((resolve) => setTimeout(resolve, 80));
        const visibleAgain = document.querySelectorAll(".invoice-source-box").length > 0;
        return JSON.stringify({ exists: true, hidden, visibleAgain });
      })()`,
      true
    );

    const templateCopyPassed = templateBefore.count === 1 && templateAfter.count === 1 && templateAfter.names.some((name) => name.includes("（コピー）"));
    // 監査チェーンの回帰確認: 再マウント（再永続化）でイベントが重複しないこと。
    const readAuditState = () =>
      evaluate(
        send,
        `(async () => {
          const read = () => new Promise((resolve) => {
            const request = indexedDB.open("ft-invoice-ai", 1);
            request.onupgradeneeded = () => {
              const db = request.result;
              if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", { keyPath: "key" });
            };
            request.onerror = () => resolve(null);
            request.onsuccess = () => {
              const db = request.result;
              if (!db.objectStoreNames.contains("kv")) { db.close(); resolve(null); return; }
              const getReq = db.transaction("kv", "readonly").objectStore("kv").get("items");
              getReq.onsuccess = () => { const value = getReq.result?.value ?? null; db.close(); resolve(value); };
              getReq.onerror = () => { db.close(); resolve(null); };
            };
          });
          const items = (await read()) || [];
          return JSON.stringify(items.map((item) => {
            const events = item.auditEvents || [];
            return {
              id: item.id,
                count: events.length,
                ops: events.map((event) => event.op),
                operators: events.map((event) => event.operator || null),
                linked: events.every((event, index) => index === 0 || event.prevHash === events[index - 1].hash),
              headHash: events.length ? events[events.length - 1].hash : null,
              auditHash: item.audit ? item.audit.hash : null,
              sourceFileHash: item.sourceFileHash || null,
              deletedAt: item.deletedAt || null
            };
          }));
        })()`,
        true
    );
    await sleep(600);
    const auditFirst = await readAuditState();
    // 確定操作が意味付けされた監査イベント（op=confirm）として追記されること。
    const confirmClicked = await evaluate(
      send,
      `(() => {
        const target = [...document.querySelectorAll(".invoice-detail-actions button")][2];
        if (!target) return JSON.stringify({ clicked: false, label: null });
        const label = target.textContent.trim();
        target.click();
        return JSON.stringify({ clicked: true, label });
      })()`
    );
    await sleep(800);
    const auditAfterConfirm = await readAuditState();
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3b#/` });
    await waitFor(send, ".app");
    await sleep(250);
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3c#/invoice` });
    await waitFor(send, ".invoice-source-map");
    await sleep(700);
    const auditSecond = await readAuditState();
    // 印刷操作も内容変更なしの監査イベントとして追記されること。
    const printClicked = await evaluate(
      send,
      `(() => {
        window.__printCalls = 0;
        window.__printSheetPresent = false;
        window.print = () => {
          window.__printCalls = (window.__printCalls || 0) + 1;
          window.__printSheetPresent = !!document.querySelector(".invoice-print-sheet");
        };
        const target = [...document.querySelectorAll(".invoice-detail-actions button")]
          .find((button) => button.textContent.includes("印刷"));
        if (!target) return JSON.stringify({ clicked: false, label: null });
        const label = target.textContent.trim();
        target.click();
        return JSON.stringify({ clicked: true, label });
      })()`
    );
    await sleep(800);
    const printStubState = await evaluate(
      send,
      `(() => JSON.stringify({
        calls: window.__printCalls || 0,
        sheetPresent: window.__printSheetPresent === true
      }))()`
    );
    const auditAfterPrint = await readAuditState();
    // 監査タイムラインが実データを表示し、操作者・操作種別で絞り込めること。
    const auditTimeline = await evaluate(
      send,
      `(async () => {
        const openButton = [...document.querySelectorAll(".invoice-tools .invoice-payment-bar button")]
          .find((button) => button.textContent.includes("操作履歴タイムライン"));
        if (!openButton) return JSON.stringify({ opened: false });
        openButton.click();
        await new Promise((resolve) => setTimeout(resolve, 180));
        const modal = document.querySelector(".invoice-audit-modal");
        const rows = [...document.querySelectorAll(".invoice-audit-event")];
        const text = rows.map((row) => row.textContent || "");
        const opSelect = [...document.querySelectorAll(".invoice-audit-filters select")][0];
        if (opSelect) {
          opSelect.value = "print";
          opSelect.dispatchEvent(new Event("change", { bubbles: true }));
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
        const filtered = [...document.querySelectorAll(".invoice-audit-event")].map((row) => row.textContent || "");
        const closeButton = modal?.querySelector(".cons-modal-close");
        closeButton?.click();
        await new Promise((resolve) => setTimeout(resolve, 80));
        return JSON.stringify({
          opened: !!modal,
          rows: rows.length,
          hasOperator: text.some((row) => row.includes("経理 太郎")),
          hasConfirm: text.some((row) => row.includes("確定")),
          hasPrint: text.some((row) => row.includes("印刷")),
          filteredRows: filtered.length,
          filteredPrintOnly: filtered.length > 0 && filtered.every((row) => row.includes("印刷")),
          closed: !document.querySelector(".invoice-audit-modal")
        });
      })()`,
      true
    );
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3b2#/` });
    await waitFor(send, ".app");
    await sleep(250);
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3b3#/invoice` });
    await waitFor(send, ".invoice-source-map");
    await sleep(700);
    const auditAfterPrintReload = await readAuditState();
    // 原票を読み込むと、ファイルの SHA-256 が項目と監査イベントに載ること。
    const pasteDispatched = await evaluate(
      send,
      `(() => {
        const target = document.querySelector(".invoice-paste");
        if (!target) return JSON.stringify({ dispatched: false });
        const event = new Event("paste", { bubbles: true, cancelable: true });
        Object.defineProperty(event, "clipboardData", {
          value: { files: [new File([new Uint8Array([97, 98, 99])], "ehon.pdf", { type: "application/pdf" })] }
        });
        const accepted = !target.dispatchEvent(event);
        return JSON.stringify({ dispatched: true, accepted });
      })()`
    );
    await sleep(900);
    const auditAfterUpload = await readAuditState();
    const readSourceState = () => evaluate(
      send,
      `(async () => {
        const rows = await new Promise((resolve) => {
          const request = indexedDB.open("ft-invoice-source-docs", 1);
          request.onerror = () => resolve([]);
          request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains("files")) db.createObjectStore("files", { keyPath: "itemId" });
          };
          request.onsuccess = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains("files")) { db.close(); resolve([]); return; }
            const getReq = db.transaction("files", "readonly").objectStore("files").getAll();
            getReq.onsuccess = () => {
              const values = getReq.result || [];
              db.close();
              resolve(values.map((row) => ({
                itemId: row.itemId,
                name: row.file?.name || null,
                size: row.file?.size || 0,
                type: row.file?.type || null
              })));
            };
            getReq.onerror = () => { db.close(); resolve([]); };
          };
        });
        return JSON.stringify(rows);
      })()`,
      true
    );
    const sourceAfterUpload = await readSourceState();

    const readPreviewState = async () => evaluate(
      send,
      `(async () => {
        const row = [...document.querySelectorAll(".invoice-item-row")]
          .find((item) => item.textContent.includes("ehon.pdf"));
        row?.click();
        await new Promise((resolve) => setTimeout(resolve, 180));
        const preview = document.querySelector(".invoice-preview img, .invoice-preview object");
        const url = preview?.getAttribute("src") || preview?.getAttribute("data") || "";
        let loadable = false;
        if (url) {
          try {
            const response = await fetch(url);
            loadable = response.ok && (await response.blob()).size > 0;
          } catch {}
        }
        return JSON.stringify({
          row: !!row,
          preview: !!preview,
          blob: url.startsWith("blob:"),
          loadable,
          source: url.startsWith("data:") ? "data" : url.startsWith("blob:") ? "blob" : "none"
        });
      })()`,
      true
    );
    const previewAfterUpload = await readPreviewState();

    // 原票が端末内DBから再読込され、リロード後もプレビューできること。
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3d#/` });
    await waitFor(send, ".app");
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3e#/invoice` });
    await waitFor(send, ".invoice-item-row");
    await sleep(700);
    const previewAfterRefresh = await readPreviewState();
    const sourceAfterRefresh = await readSourceState();

    // 論理削除後も原票を保持し、リロードを挟んだゴミ箱復元で再表示できること。
    const deleteClicked = await evaluate(
      send,
      `(() => {
        const target = [...document.querySelectorAll(".invoice-detail-actions button")]
          .find((button) => button.textContent.includes("削除"));
        if (!target) return JSON.stringify({ clicked: false });
        target.click();
        return JSON.stringify({ clicked: true });
      })()`
    );
    await sleep(800);
    const auditAfterDelete = await readAuditState();
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3f#/` });
    await waitFor(send, ".app");
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=3g#/invoice` });
    await waitFor(send, ".invoice-client");
    await sleep(700);
    const trashOpened = await evaluate(
      send,
      `(() => {
        const target = document.querySelector(".invoice-trash-open");
        if (!target) return JSON.stringify({ opened: false });
        target.click();
        return JSON.stringify({ opened: true });
      })()`
    );
    await sleep(250);
    const restoreClicked = await evaluate(
      send,
      `(() => {
        const cards = document.querySelectorAll(".cons-modal .cons-log-card");
        const target = document.querySelector(".cons-modal .cons-log-card .cons-btn.ghost");
        if (!target) return JSON.stringify({ clicked: false, cards: cards.length });
        target.click();
        return JSON.stringify({ clicked: true, cards: cards.length });
      })()`
    );
    await sleep(800);
    await evaluate(send, `(() => { document.querySelector(".cons-modal-close")?.click(); return JSON.stringify({ ok: true }); })()`);
    await sleep(300);
    const previewAfterRestore = await readPreviewState();
    const sourceAfterRestore = await readSourceState();
    const auditAfterRestore = await readAuditState();
    const deletedRow = auditAfterDelete.find((row) => !!row.deletedAt);
    const restoredRow = auditAfterRestore.find((row) => row.id === deletedRow?.id);
      const auditChainPassed =
        operatorChip.text.includes("経理 太郎") &&
        auditFirst.length === 1 &&
        auditFirst[0].count === 1 &&
        auditFirst[0].ops[0] === "create" &&
        auditFirst[0].operators[0] === "経理 太郎（経理部）" &&
        auditFirst[0].linked === true &&
      auditFirst[0].headHash === auditFirst[0].auditHash &&
      confirmClicked.clicked === true &&
        auditAfterConfirm.length === 1 &&
        auditAfterConfirm[0].count === 2 &&
        auditAfterConfirm[0].ops[1] === "confirm" &&
        auditAfterConfirm[0].operators[1] === "経理 太郎（経理部）" &&
      auditAfterConfirm[0].linked === true &&
      auditAfterConfirm[0].headHash === auditAfterConfirm[0].auditHash &&
      auditSecond.length === auditFirst.length &&
      auditSecond[0].count === auditAfterConfirm[0].count &&
      auditSecond[0].headHash === auditAfterConfirm[0].headHash &&
      printClicked.clicked === true &&
      printClicked.label.includes("印刷") &&
      printStubState.calls === 1 &&
      printStubState.sheetPresent === true &&
      auditAfterPrint.length === 1 &&
      auditAfterPrint[0].count === auditAfterConfirm[0].count + 1 &&
      auditAfterPrint[0].ops[auditAfterPrint[0].ops.length - 1] === "print" &&
      auditAfterPrint[0].operators[auditAfterPrint[0].operators.length - 1] === "経理 太郎（経理部）" &&
      auditAfterPrint[0].linked === true &&
      auditAfterPrint[0].headHash === auditAfterPrint[0].auditHash &&
      auditTimeline.opened === true &&
      auditTimeline.rows >= 3 &&
      auditTimeline.hasOperator === true &&
      auditTimeline.hasConfirm === true &&
      auditTimeline.hasPrint === true &&
      auditTimeline.filteredRows === 1 &&
      auditTimeline.filteredPrintOnly === true &&
      auditTimeline.closed === true &&
      auditAfterPrintReload.length === 1 &&
      auditAfterPrintReload[0].count === auditAfterPrint[0].count &&
      auditAfterPrintReload[0].headHash === auditAfterPrint[0].headHash &&
      pasteDispatched.dispatched === true &&
      auditAfterUpload.length === 2 &&
      auditAfterUpload.some(
        (row) =>
          row.sourceFileHash === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" &&
          row.count === 1 &&
          row.ops[0] === "create" &&
          row.linked === true
      ) &&
      deleteClicked.clicked === true &&
      !!deletedRow &&
      deletedRow.ops[deletedRow.ops.length - 1] === "delete" &&
      deletedRow.linked === true &&
      deletedRow.headHash === deletedRow.auditHash &&
      previewAfterUpload.row === true &&
      previewAfterUpload.preview === true &&
      previewAfterUpload.loadable === true &&
      previewAfterRefresh.row === true &&
      previewAfterRefresh.preview === true &&
      previewAfterRefresh.blob === true &&
      previewAfterRefresh.loadable === true &&
      trashOpened.opened === true &&
      restoreClicked.clicked === true &&
      restoreClicked.cards === 1 &&
      previewAfterRestore.row === true &&
      previewAfterRestore.preview === true &&
      previewAfterRestore.blob === true &&
      previewAfterRestore.loadable === true &&
      !!restoredRow &&
      !restoredRow.deletedAt &&
      restoredRow.ops.length > deletedRow.ops.length &&
      restoredRow.ops.includes("restore") &&
      restoredRow.ops[restoredRow.ops.length - 1] === "restore" &&
      restoredRow.linked === true &&
      restoredRow.headHash === restoredRow.auditHash;

    // 検証ゲート: エラーは確定を拒否し、要確認だけなら明示同意を求める。
    await resetSite(send, "validation-gate");
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=5#/invoice` });
    await waitFor(send, ".invoice-item-row");
    await sleep(600);
    // 一括確定はエラーだけでなく「要確認」も無言で通さず、個別確認に残す。
    const gateBatchHeldBack = await evaluate(
      send,
      `(async () => {
        const button = [...document.querySelectorAll("button")]
          .find((node) => (node.textContent || "").includes("一括確定"));
        button?.click();
        await new Promise((resolve) => setTimeout(resolve, 300));
        const toast = [...document.querySelectorAll(".toast")].map((node) => node.textContent || "").join(" / ");
        const statuses = [...document.querySelectorAll(".invoice-item-status")]
          .map((node) => node.textContent?.trim() || "");
        return JSON.stringify({
          clicked: !!button,
          heldBack: toast.includes("一括確定できる書類はありませんでした"),
          statuses
        });
      })()`,
      true
    );
    const gateErrorBlocked = await evaluate(
      send,
      `(async () => {
        [...document.querySelectorAll(".invoice-item-row")][0]?.click();
        await new Promise((resolve) => setTimeout(resolve, 150));
        const button = [...document.querySelectorAll(".invoice-detail-actions button")]
          .find((node) => (node.textContent || "").trim() === "確定");
        button?.click();
        await new Promise((resolve) => setTimeout(resolve, 300));
        const toast = [...document.querySelectorAll(".toast")].map((node) => node.textContent || "").join(" / ");
        const status = [...document.querySelectorAll(".invoice-item-row")][0]
          ?.querySelector(".invoice-item-status")?.textContent?.trim() || "";
        return JSON.stringify({
          clicked: !!button,
          blocked: toast.includes("エラーが残っているため確定できません"),
          status
        });
      })()`,
      true
    );
    const gateWarnAcknowledgement = await evaluate(
      send,
      `(async () => {
        [...document.querySelectorAll(".invoice-item-row")][1]?.click();
        await new Promise((resolve) => setTimeout(resolve, 150));
        const button = [...document.querySelectorAll(".invoice-detail-actions button")]
          .find((node) => (node.textContent || "").trim() === "確定");
        let message = "";
        window.confirm = (text) => { message = String(text || ""); return false; };
        button?.click();
        await new Promise((resolve) => setTimeout(resolve, 250));
        const statusAfterCancel = [...document.querySelectorAll(".invoice-item-row")][1]
          ?.querySelector(".invoice-item-status")?.textContent?.trim() || "";
        window.confirm = () => true;
        button?.click();
        await new Promise((resolve) => setTimeout(resolve, 250));
        const statusAfterAccept = [...document.querySelectorAll(".invoice-item-row")][1]
          ?.querySelector(".invoice-item-status")?.textContent?.trim() || "";
        return JSON.stringify({
          requested: message.includes("要確認"),
          statusAfterCancel,
          statusAfterAccept
        });
      })()`,
      true
    );
    const gatePassed =
      gateBatchHeldBack.clicked === true &&
      gateBatchHeldBack.heldBack === true &&
      gateBatchHeldBack.statuses.length === 2 &&
      gateBatchHeldBack.statuses.every((status) => status === "確認待ち") &&
      gateErrorBlocked.clicked === true &&
      gateErrorBlocked.blocked === true &&
      gateErrorBlocked.status === "確認待ち" &&
      gateWarnAcknowledgement.requested === true &&
      gateWarnAcknowledgement.statusAfterCancel === "確認待ち" &&
      gateWarnAcknowledgement.statusAfterAccept === "確認済み";

    const gatingPassed =
      gating.newClientDisabled === true &&
      gating.clientCount === 1 &&
      gating.uploadBeforeClient === true &&
      gating.clientCollapsible === true &&
      gating.emptyPanelsHidden === true &&
      gating.quicknavCount === 1;
    const sourceMapPassed =
      sourceMapFocus.active === true &&
      sourceMapFocus.coverage === "原票座標 100%" &&
      sourceMapClick.clicked === true &&
      sourceMapClick.focused === true &&
      sourceMapToggle.exists === true &&
      sourceMapToggle.hidden === true &&
      sourceMapToggle.visibleAgain === true;
    console.log(JSON.stringify({ templateBefore, templateAfter, templateCopyPassed, gating, gatingPassed, sourceMapFocus, sourceMapClick, sourceMapToggle, sourceMapPassed, gateBatchHeldBack, gateErrorBlocked, gateWarnAcknowledgement, gatePassed, operatorChip, auditFirst, confirmClicked, auditAfterConfirm, auditSecond, printClicked, printStubState, auditAfterPrint, auditTimeline, auditAfterPrintReload, pasteDispatched, auditAfterUpload, sourceAfterUpload, previewAfterUpload, previewAfterRefresh, sourceAfterRefresh, deleteClicked, auditAfterDelete, trashOpened, restoreClicked, previewAfterRestore, sourceAfterRestore, auditAfterRestore, auditChainPassed }));
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));

    if (!templateCopyPassed || !gatingPassed || !sourceMapPassed || !auditChainPassed || !gatePassed) process.exitCode = 1;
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

import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.UI_DEEP_PORT || 4198);
const DEBUG_PORT = Number(process.env.UI_DEEP_DEBUG_PORT || 9228);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const TOOL_ROUTES = [
  "docx2pdf",
  "pdf2docx",
  "docx2html",
  "merge",
  "split",
  "pdf2img",
  "img2pdf",
  "imgconvert",
  "webimages",
  "ocr",
  "watermark",
  "tableextract",
  "excel",
  "diff",
  "compress",
  "pdfencrypt",
];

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

async function waitFor(send, selector) {
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(send, `JSON.stringify({ ready: !!document.querySelector(${JSON.stringify(selector)}) })`);
    if (ready.ready) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${selector}`);
}

async function waitForRoute(send, selector, hash = "") {
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(
      send,
      `JSON.stringify({
        ready: !!document.querySelector(${JSON.stringify(selector)}) && location.hash === ${JSON.stringify(hash)},
        hash: location.hash,
        selector: !!document.querySelector(${JSON.stringify(selector)})
      })`
    );
    if (ready.ready) {
      await evaluate(
        send,
        `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve("stable"))))`
      );
      return;
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for route ${hash || "(root)"} and ${selector}`);
}

async function openInvoiceToolsModal(send, label, selector) {
  const opened = await evaluate(
    send,
    `JSON.stringify((() => {
      const details = document.querySelector(".invoice-tools");
      if (details && !details.open) details.querySelector("summary")?.click();
      const button = [...document.querySelectorAll(".invoice-tools .invoice-payment-bar button")]
        .find((candidate) => candidate.textContent.includes(${JSON.stringify(label)}));
      if (!button) return { clicked: false, buttons: [...document.querySelectorAll(".invoice-tools .invoice-payment-bar button")].map((item) => item.textContent.trim()) };
      button.click();
      return { clicked: true, label: button.textContent.trim() };
    })())`
  );
  if (!opened.clicked) throw new Error(`Invoice tool button not found: ${label} ${JSON.stringify(opened.buttons)}`);
  await waitFor(send, selector);
  await sleep(350);
  await evaluate(send, `document.querySelector(${JSON.stringify(selector)})?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
}

async function closeModal(send, selector) {
  await evaluate(send, `document.querySelector(${JSON.stringify(selector)})?.querySelector(".cons-modal-close")?.click(); "ok"`);
  for (let i = 0; i < 20; i++) {
    const closed = await evaluate(send, `JSON.stringify({ closed: !document.querySelector(${JSON.stringify(selector)}) })`);
    if (closed.closed) return;
    await sleep(100);
  }
  throw new Error(`Modal did not close: ${selector}`);
}

async function auditModal(send, selector) {
  const audit = await evaluate(send, AUDIT_JS(`${selector} *`));
  const geometry = await evaluate(
    send,
    `JSON.stringify((() => {
      const modal = document.querySelector(${JSON.stringify(selector)});
      if (!modal) return { present: false };
      const rect = modal.getBoundingClientRect();
      const style = getComputedStyle(modal);
      return {
        present: true,
        viewport: [window.innerWidth, window.innerHeight],
        rect: [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)],
        horizontalOverflow: modal.scrollWidth - modal.clientWidth,
        verticalOverflow: modal.scrollHeight - modal.clientHeight,
        overflowX: style.overflowX,
        overflowY: style.overflowY
      };
    })())`
  );
  return { audit, geometry };
}

const routeHash = (route) => {
  const index = route.indexOf("#");
  return index === -1 ? "" : route.slice(index);
};

const AUDIT_JS = (scope) => `(() => {
  const vw = window.innerWidth;
  const all = Array.from(document.querySelectorAll(${JSON.stringify(scope)}));
  const issues = [];
  const visible = (el) => {
    if (el.closest("details:not([open])")) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const text = (el) => (el.textContent || "").replace(/\\s+/g, " ").trim();
  const cls = (el) => String(el.className || "").slice(0, 80);
  const clipsHorizontally = (cs) =>
    cs.overflowX === "hidden" || cs.overflowX === "clip" || cs.overflowX === "scroll";
  const scrollableAncestor = (el) => {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const cs = getComputedStyle(node);
      if (cs.overflowX === "auto" || cs.overflowX === "scroll" || cs.overflowY === "auto" || cs.overflowY === "scroll") return true;
      node = node.parentElement;
    }
    return false;
  };
  const clippedByAncestor = (el, r) => {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const cs = getComputedStyle(node);
      if ((cs.overflowY === "auto" || cs.overflowY === "scroll" || cs.overflowY === "hidden" || cs.overflowY === "clip") && node !== document.documentElement) {
        const ar = node.getBoundingClientRect();
        if (r.top < ar.top - 1 || r.bottom > ar.bottom + 1 || r.left < ar.left - 1 || r.right > ar.right + 1) return true;
      }
      node = node.parentElement;
    }
    return false;
  };

  for (const el of all) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const inViewport = r.top >= -2 && r.bottom <= window.innerHeight + 2;
    const inClip = inViewport && !clippedByAncestor(el, r);
    const txt = text(el);
    if (inClip && !scrollableAncestor(el) && (r.left < -1 || r.right > vw + 1)) {
      issues.push({ type: "out-of-viewport", tag: el.tagName, cls: cls(el), left: Math.round(r.left), right: Math.round(r.right), text: txt.slice(0, 40) });
    }
    if (inClip && clipsHorizontally(cs) && el.scrollWidth > el.clientWidth + 2 && txt) {
      issues.push({ type: "text-clip", tag: el.tagName, cls: cls(el), client: el.clientWidth, scroll: el.scrollWidth, text: txt.slice(0, 60) });
    }
    if (inClip && cs.whiteSpace === "nowrap" && el.scrollWidth > el.clientWidth + 2 && txt) {
      issues.push({ type: "nowrap-overflow", tag: el.tagName, cls: cls(el), client: el.clientWidth, scroll: el.scrollWidth, text: txt.slice(0, 60) });
    }
    const fs = parseFloat(cs.fontSize);
    if (inClip && fs > 0 && fs < 11 && txt) {
      issues.push({ type: "tiny-font", tag: el.tagName, cls: cls(el), size: fs, text: txt.slice(0, 40) });
    }
  }

  const interactives = all.filter((el) => {
    if (!visible(el) || !/^(button|input|select|textarea|a)$/i.test(el.tagName)) return false;
    const r = el.getBoundingClientRect();
    return r.top >= -2 && r.bottom <= window.innerHeight + 2 && !clippedByAncestor(el, r);
  });
  for (let i = 0; i < interactives.length; i++) {
    for (let j = i + 1; j < interactives.length; j++) {
      const a = interactives[i];
      const b = interactives[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const ix = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
      const iy = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
      const area = ix * iy;
      const smaller = Math.min(ra.width * ra.height, rb.width * rb.height);
      if (area > 12 && smaller > 0 && area / smaller > 0.25) {
        issues.push({
          type: "interactive-overlap",
          a: a.tagName + "." + cls(a),
          b: b.tagName + "." + cls(b),
          area: Math.round(area),
          aRect: [Math.round(ra.left), Math.round(ra.top), Math.round(ra.width), Math.round(ra.height)],
          bRect: [Math.round(rb.left), Math.round(rb.top), Math.round(rb.width), Math.round(rb.height)],
          aText: text(a).slice(0, 40),
          bText: text(b).slice(0, 40),
        });
      }
    }
  }

  const seen = new Set();
  const unique = issues.filter((issue) => {
    const key = issue.type + "|" + issue.cls + "|" + (issue.text || issue.a || "");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return JSON.stringify({
    overflow: document.documentElement.scrollWidth - vw,
    count: unique.length,
    issues: unique.slice(0, 80),
    overflowCulprits: (document.documentElement.scrollWidth - vw > 0
      ? all
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return visible(el) && (r.left < -1 || r.right > vw + 1);
          })
          .slice(0, 12)
          .map((el) => ({
            tag: el.tagName,
            cls: cls(el),
            left: Math.round(el.getBoundingClientRect().left),
            right: Math.round(el.getBoundingClientRect().right),
            width: Math.round(el.getBoundingClientRect().width),
            text: text(el).slice(0, 50),
          }))
      : []),
  });
})()`;

const SEED_INVOICE = `(() => {
  const now = new Date().toISOString();
  const fields = {
    docType: "invoice",
    issuer: "株式会社テスト商事",
    invoiceNumber: "INV-2026-0001",
    issueDate: "2026-08-01",
    dueDate: "2026-08-31",
    subtotal: "000100000",
    tax: "10000",
    total: "110000",
    registrationNumber: "T1234567890123",
    paymentMethod: "振込",
    bankInfo: "みずほ銀行",
    notes: "コンサルティング業務に関する請求",
    receiptNumber: "",
    amount: "",
    taxIncluded: "税込",
    itemName: "システム導入支援"
  };
  const confidence = Object.fromEntries(Object.keys(fields).map((key) => [key, key === "issueDate" ? 40 : 95]));
  localStorage.setItem("ft-invoice-clients-v1", JSON.stringify([
    { id: "default", name: "テスト企業", industry: "建設業", accountingSoftware: "freee", defaultExportFormat: "freee", createdAt: now, updatedAt: now },
    { id: "client-2", name: "第二顧客・税理士事務所", industry: "運送業", accountingSoftware: "moneyforward", defaultExportFormat: "moneyforward", createdAt: now, updatedAt: now }
  ]));
  localStorage.setItem("ft-invoice-batches-v1", JSON.stringify([
    { id: "batch-1", name: "2026年8月分 請求書・領収書", clientId: "default", status: "review", createdAt: now, updatedAt: now, itemIds: ["item-1", "item-2"] }
  ]));
  localStorage.setItem("ft-invoice-items-v1", JSON.stringify([
    { id: "item-1", batchId: "batch-1", clientId: "default", fileName: "請求書_株式会社テスト商事_20260801.pdf", fileType: "pdf", status: "review", ocrText: "株式会社テスト商事 御中", fields, confidence, fingerprint: { pageWidth: 1240, pageHeight: 1754, blockCount: 6, cells: [1, 2, 3], hasStamp: true } },
    { id: "item-2", batchId: "batch-1", clientId: "default", fileName: "領収書_20260801.jpg", fileType: "image", status: "confirmed", ocrText: "領収書", fields: { ...fields, docType: "receipt", invoiceNumber: "", total: "5500" }, confidence, fingerprint: { pageWidth: 1240, pageHeight: 1754, blockCount: 4, cells: [1, 2], hasStamp: false } }
  ]));
  localStorage.setItem("ft-invoice-templates-v1", JSON.stringify([
    { id: "tpl-1", name: "テスト企業 請求書テンプレート", clientId: "default", createdAt: now, updatedAt: now, fingerprint: { pageWidth: 1240, pageHeight: 1754, blockCount: 6, cells: [1, 2, 3], hasStamp: true }, fieldMapping: {} }
  ]));
  localStorage.setItem("ft-invoice-corrections-v1", JSON.stringify([
    { id: "fix-1", itemId: "item-1", clientId: "default", field: "issueDate", from: "", to: "2026-08-01", at: now }
  ]));
  localStorage.setItem("ft-invoice-metadata-consent", "off");
  localStorage.setItem("ft-pro-usage", JSON.stringify({ date: "", count: 0, firstUse: Date.now() }));
  window.__seedInvoiceIntoIndexedDb = () => new Promise((resolve) => {
    const request = indexedDB.open("ft-invoice-ai", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", { keyPath: "key" });
    };
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      store.put({ key: "items", value: JSON.parse(localStorage.getItem("ft-invoice-items-v1") || "[]") });
      store.put({ key: "clients", value: JSON.parse(localStorage.getItem("ft-invoice-clients-v1") || "[]") });
      store.put({ key: "batches", value: JSON.parse(localStorage.getItem("ft-invoice-batches-v1") || "[]") });
      store.put({ key: "templates", value: JSON.parse(localStorage.getItem("ft-invoice-templates-v1") || "[]") });
      store.put({ key: "corrections", value: JSON.parse(localStorage.getItem("ft-invoice-corrections-v1") || "[]") });
      tx.oncomplete = () => resolve("seeded");
      tx.onerror = () => resolve("seed-error");
    };
    request.onerror = () => resolve("seed-open-error");
  });
})()`;

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-ui-deep-"));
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
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (location.search.includes("invoice-seeded=1")) { ${SEED_INVOICE} }`,
    });

    const report = {};
    const desktop = [
      { name: "home", route: "/", selector: ".app" },
      { name: "pricing", route: "/#/pricing", selector: ".pricing-page" },
      { name: "legal", route: "/#/legal", selector: ".legal-page" },
      { name: "invoice-empty", route: "/#/invoice", selector: ".invoice-workspace" },
      { name: "invoice-seeded", route: "/?invoice-seeded=1#/invoice", selector: ".invoice-workspace" },
      { name: "create", route: "/#/create", selector: ".create-workspace" },
      ...TOOL_ROUTES.map((route) => ({ name: "tool-" + route, route: "/#/tool/" + route, selector: ".tool-page" })),
    ];
    for (const page of desktop) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 1000,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send("Page.navigate", { url: `${BASE_URL}${page.route}` });
      await waitFor(send, page.selector);
      if (page.name === "invoice-seeded") {
        await evaluate(send, `window.__seedInvoiceIntoIndexedDb ? window.__seedInvoiceIntoIndexedDb() : "no-seed"`);
        await send("Page.reload", { ignoreCache: true });
        await waitFor(send, page.selector);
      }
      await sleep(350);
      await evaluate(send, `document.querySelector(".main")?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
      report[page.name] = await evaluate(send, AUDIT_JS("body *"));
      if (page.name === "home") {
        report["topnav"] = await evaluate(
          send,
          `JSON.stringify((() => {
            const style = (el) => el ? {
              bg: getComputedStyle(el).backgroundColor,
              border: getComputedStyle(el).borderTopWidth + " " + getComputedStyle(el).borderTopStyle,
              width: Math.round(el.getBoundingClientRect().width),
              height: Math.round(el.getBoundingClientRect().height)
            } : null;
            return {
              langExists: !!document.querySelector(".app-lang-select"),
              feedback: style(document.querySelector(".topnav-feedback")),
              theme: style(document.querySelector(".theme-toggle"))
            };
          })())`
        );
      }
      if (page.name === "invoice-seeded") {
        report["invoice-validation-marks"] = await evaluate(
          send,
          `JSON.stringify((() => {
            const issueField = document.querySelector('[data-invoice-field="issueDate"]');
            const amountField = document.querySelector('[data-invoice-field="subtotal"]');
            return {
              issueLow: !!issueField && issueField.classList.contains("low"),
              amountSuspicious: !!amountField && amountField.classList.contains("suspicious"),
              warnLegend: !!document.querySelector(".invoice-source-legend .warn"),
              amountValue: amountField ? amountField.querySelector("input")?.value : null,
              validationText: document.querySelector(".invoice-validation")?.textContent?.slice(0, 120) || null,
              warnNotice: document.querySelector(".invoice-validation-warn")?.textContent?.trim() || null
            };
          })())`
        );
      }
      if (page.name === "pricing") {
        report["plan-flag"] = await evaluate(
          send,
          `JSON.stringify((() => {
            const el = document.querySelector(".plan-flag");
            if (!el) return { exists: false };
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return {
              exists: true,
              position: cs.position,
              lineHeight: cs.lineHeight,
              whiteSpace: cs.whiteSpace,
              letterSpacing: cs.letterSpacing,
              wraps: el.scrollWidth > el.clientWidth + 1,
              rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]
            };
          })())`
        );
      }
    }

    await send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    for (const page of desktop.slice(0, 6)) {
      await send("Page.navigate", { url: `${BASE_URL}${page.route}` });
      await waitForRoute(send, page.selector, routeHash(page.route));
      await sleep(350);
      await evaluate(send, `document.querySelector(".main")?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
      report[page.name + "-mobile"] = await evaluate(send, AUDIT_JS("body *"));
    }
    await send("Page.navigate", { url: `${BASE_URL}/?gate=1#/tool/ocr` });
    await waitFor(send, ".tool-page");
    await sleep(350);
    await evaluate(send, `document.querySelector(".main")?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
    report["tool-ocr-mobile"] = await evaluate(send, AUDIT_JS("body *"));

    for (const width of [320, 768]) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height: width < 400 ? 700 : 900,
        deviceScaleFactor: 1,
        mobile: true,
      });
      for (const page of [
        { name: "home", route: "/", selector: ".app" },
        { name: "pricing", route: "/#/pricing", selector: ".pricing-page" },
        { name: "invoice-empty", route: "/#/invoice", selector: ".invoice-workspace" },
        { name: "tool-ocr", route: "/#/tool/ocr", selector: ".tool-page" },
      ]) {
        await send("Page.navigate", { url: `${BASE_URL}${page.route}` });
        await waitForRoute(send, page.selector, routeHash(page.route));
        await sleep(300);
        await evaluate(send, `document.querySelector(".main")?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
        report[page.name + "-" + width] = await evaluate(send, AUDIT_JS("body *"));
      }
    }

    // Overlay states on the home page.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await evaluate(
      send,
      `localStorage.setItem("ft-pro-usage", JSON.stringify({ date: new Date().toDateString(), count: 3, firstUse: 0 }))`
    );
    await send("Page.navigate", { url: `${BASE_URL}/?gate=2#/tool/ocr` });
    await waitFor(send, ".pro-gate");
    await evaluate(send, `document.querySelector(".pro-gate button").click()`);
    await waitFor(send, ".pricing-modal");
    await sleep(300);
    await evaluate(send, `document.querySelector(".pricing-modal")?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
    report["pricing-modal"] = await evaluate(send, AUDIT_JS(".pricing-modal *"));
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, nativeVirtualKeyCode: 75, modifiers: 2 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, nativeVirtualKeyCode: 75, modifiers: 2 });
    await waitFor(send, ".cmd-palette");
    await sleep(300);
    await evaluate(send, `document.querySelector(".cmd-palette")?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
    report["command-palette"] = await evaluate(send, AUDIT_JS(".cmd-palette *"));
    await evaluate(send, `document.querySelector(".cmd-overlay")?.click()`);
    await sleep(250);
    await evaluate(send, `document.querySelector(".topnav-feedback")?.click()`);
    await waitFor(send, ".feedback-modal");
    await sleep(300);
    await evaluate(send, `document.querySelector(".feedback-modal")?.scrollTo(0,0); window.scrollTo(0,0); "ok"`);
    report["feedback-modal"] = await evaluate(send, AUDIT_JS(".feedback-modal *"));

    for (const viewport of [
      { name: "desktop", width: 1440, height: 1000, mobile: false },
      { name: "390", width: 390, height: 844, mobile: true },
      { name: "360", width: 360, height: 740, mobile: true },
    ]) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: viewport.mobile,
      });
      await send("Page.navigate", { url: `${BASE_URL}/?invoice-seeded=1#/invoice` });
      await waitFor(send, ".invoice-tools");
      await sleep(400);

      await openInvoiceToolsModal(send, "全ボードバックアップ", ".backup-modal");
      report[`backup-modal-${viewport.name}`] = await auditModal(send, ".backup-modal");
      await closeModal(send, ".backup-modal");

      await openInvoiceToolsModal(send, "同期", ".sync-modal");
      report[`sync-modal-${viewport.name}`] = await auditModal(send, ".sync-modal");
      await closeModal(send, ".sync-modal");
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

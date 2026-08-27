import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// ---------------------------------------------------------------------------
// Synthetic invoice/receipt sample generator for the OCR accuracy harness.
// Draws invoices on a canvas in headless Edge and writes PNG files + labels
// into samples/ocr/. This establishes the "ideal printed-text" baseline;
// real photos can be added to the same folder later (labels.json merges).
// ---------------------------------------------------------------------------

const ROOT = resolve(import.meta.dirname, "..");
const DEBUG_PORT = Number(process.env.SAMPLE_DEBUG_PORT || 9234);
const SAMPLES_DIR = join(ROOT, "samples", "ocr");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const DRAW = `
function makeDoc(kind) {
  const c = document.createElement("canvas");
  c.width = 1240;
  c.height = 1754;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#111827";
  ctx.font = "36px 'MS Gothic','Yu Gothic UI',sans-serif";
  ctx.textBaseline = "top";
  const row = (x, y, t, bold = false) => { if (bold) { ctx.fillStyle = "#111827"; } ctx.fillText(t, x, y); };
  const data = kind.data;
  if (kind.layout === "table") {
    row(60, 60, "請求書", true);
    row(680, 60, "No. " + data.invoiceNumber);
    row(680, 120, "発行日: " + data.issueDate);
    row(680, 180, "支払期限: " + data.dueDate);
    row(60, 260, "株式会社青山商事" + " 様");
    row(60, 400, "下記のとおりご請求申し上げます。");
    let y = 520;
    ctx.strokeStyle = "#333";
    ctx.strokeRect(60, y, 1120, 60);
    row(80, y + 10, "品名");
    row(560, y + 10, "数量");
    row(760, y + 10, "単価");
    row(980, y + 10, "金額");
    y += 60;
    for (const it of data.rows) {
      ctx.strokeRect(60, y, 1120, 70);
      row(80, y + 12, it.name);
      row(560, y + 12, it.qty);
      row(760, y + 12, it.unit);
      row(980, y + 12, it.amount);
      y += 70;
    }
    row(60, y + 40, "小計（税抜）");
    row(980, y + 40, data.subtotal);
    row(60, y + 100, "消費税（10%）");
    row(980, y + 100, data.tax);
    row(60, y + 160, "合計（税込）");
    row(980, y + 160, data.total);
    row(60, y + 260, "登録番号: " + data.reg);
    row(60, y + 320, "支払方法: 銀行振込");
    row(60, y + 380, "振込先: みずほ銀行 青山支店 普通 1234567");
    row(60, y + 460, "備考: お振込のほどよろしくお願い申し上げます。");
  } else if (kind.layout === "left") {
    row(60, 60, "請求書", true);
    row(60, 140, "発行: " + data.issuer);
    row(60, 200, "No. " + data.invoiceNumber);
    row(60, 260, "発行日: " + data.issueDate);
    row(60, 360, data.client + " 様");
    let y = 520;
    ctx.strokeRect(60, y, 1120, 60);
    row(80, y + 10, "品名");
    row(560, y + 10, "数量");
    row(760, y + 10, "単価");
    row(980, y + 10, "金額");
    y += 60;
    for (const it of data.rows) {
      ctx.strokeRect(60, y, 1120, 70);
      row(80, y + 12, it.name);
      row(560, y + 12, it.qty);
      row(760, y + 12, it.unit);
      row(980, y + 12, it.amount);
      y += 70;
    }
    row(60, y + 40, "小計");
    row(980, y + 40, data.subtotal);
    row(60, y + 100, "消費税（8%）");
    row(980, y + 100, data.tax);
    row(60, y + 160, "合計");
    row(980, y + 160, data.total);
    row(60, y + 260, "登録番号: " + data.reg);
    row(60, y + 340, "お支払い期限: " + data.dueDate);
  } else {
    ctx.strokeStyle = "#333";
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, 1180, 1694);
    ctx.lineWidth = 1;
    row(60, 60, "領収書", true);
    row(680, 60, "No. " + data.receiptNumber);
    row(680, 120, "発行日: " + data.issueDate);
    row(60, 240, data.issuer);
    row(60, 300, "登録番号: " + data.reg);
    row(60, 420, "但し書き: " + data.itemName);
    row(60, 520, "金額: " + data.amount + "円");
    row(60, 600, "（" + data.taxIncluded + "）");
    row(60, 700, "上記正に領収いたしました。");
  }
  return c.toDataURL("image/png");
}
`;

const SAMPLES = [
  {
    file: "s1-invoice-table.png",
    layout: "table",
    data: {
      invoiceNumber: "INV-2026-0101",
      issueDate: "2026-08-10",
      dueDate: "2026-08-31",
      rows: [
        { name: "商品A", qty: "2", unit: "1,000", amount: "2,000" },
        { name: "商品B", qty: "3", unit: "500", amount: "1,500" },
      ],
      subtotal: "3,500",
      tax: "350",
      total: "3,850",
      reg: "T1234567890123",
    },
    expected: {
      docType: "invoice",
      issuer: "株式会社青山商事",
      invoiceNumber: "INV-2026-0101",
      issueDate: "2026-08-10",
      dueDate: "2026-08-31",
      subtotal: "3500",
      tax: "350",
      total: "3850",
      registrationNumber: "T1234567890123",
    },
  },
  {
    file: "s2-receipt.png",
    layout: "receipt",
    data: {
      receiptNumber: "R-2041",
      issueDate: "2026-08-12",
      issuer: "株式会社白川運輸",
      reg: "T9876543210987",
      itemName: "運送料",
      amount: "5,500",
      taxIncluded: "税込",
    },
    expected: {
      docType: "receipt",
      issuer: "株式会社白川運輸",
      issueDate: "2026-08-12",
      amount: "5500",
      taxIncluded: "税込",
      registrationNumber: "T9876543210987",
      itemName: "運送料",
    },
  },
  {
    file: "s3-invoice-left.png",
    layout: "left",
    data: {
      issuer: "テスト商事合同会社",
      invoiceNumber: "SH-2026-002",
      issueDate: "2026-08-15",
      dueDate: "2026-09-15",
      client: "株式会社サンプル工業 御中",
      rows: [
        { name: "コンサルティング料", qty: "1", unit: "10,000", amount: "10,000" },
      ],
      subtotal: "10,000",
      tax: "800",
      total: "10,800",
      reg: "T1111222233334",
    },
    expected: {
      docType: "invoice",
      issuer: "テスト商事合同会社",
      invoiceNumber: "SH-2026-002",
      issueDate: "2026-08-15",
      subtotal: "10000",
      tax: "800",
      total: "10800",
      registrationNumber: "T1111222233334",
    },
  },
  {
    file: "s4-invoice-table2.png",
    layout: "table",
    data: {
      invoiceNumber: "SK-026",
      issueDate: "2026-08-20",
      dueDate: "2026-09-10",
      rows: [
        { name: "部品X", qty: "5", unit: "2,000", amount: "10,000" },
        { name: "部品Y", qty: "10", unit: "1,000", amount: "10,000" },
      ],
      subtotal: "20,000",
      tax: "2,000",
      total: "22,000",
      reg: "T4444555566667",
    },
    expected: {
      docType: "invoice",
      issuer: "株式会社青山商事",
      invoiceNumber: "SK-026",
      issueDate: "2026-08-20",
      subtotal: "20000",
      tax: "2000",
      total: "22000",
      registrationNumber: "T4444555566667",
    },
  },
  {
    file: "s5-receipt-small.png",
    layout: "receipt",
    data: {
      receiptNumber: "R-9901",
      issueDate: "2026-08-22",
      issuer: "有限会社みどり商店",
      reg: "",
      itemName: "消耗品",
      amount: "1,280",
      taxIncluded: "税込",
    },
    expected: {
      docType: "receipt",
      issuer: "有限会社みどり商店",
      issueDate: "2026-08-22",
      amount: "1280",
      taxIncluded: "税込",
      itemName: "消耗品",
    },
  },
];

async function main() {
  const profileDir = mkdtempSync(join(tmpdir(), "sample-gen-"));
  const browserPath =
    process.env.E2E_BROWSER_PATH ||
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  const edge = spawn(
    browserPath,
    ["--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profileDir}`, "about:blank"],
    { stdio: "ignore", windowsHide: true }
  );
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
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message));
        else p.resolve(m.result);
      }
    };
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    await send("Runtime.enable");

    const labels = {};
    for (const sample of SAMPLES) {
      const res = await send("Runtime.evaluate", {
        expression: `${DRAW}
        (function(){ const s = ${JSON.stringify(sample)}; const dataUrl = makeDoc(s); return JSON.stringify({ dataUrl: dataUrl }); })()`,
        returnByValue: true,
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      const out = JSON.parse(res.result.value);
      const base64 = out.dataUrl.split(",")[1];
      writeFileSync(join(SAMPLES_DIR, sample.file), Buffer.from(base64, "base64"));
      labels[sample.file] = sample.expected;
      console.log("generated:", sample.file);
    }
    writeFileSync(join(SAMPLES_DIR, "labels.json"), JSON.stringify(labels, null, 2), "utf8");
    console.log("labels.json written with", Object.keys(labels).length, "samples");
    ws.close();
  } finally {
    edge.kill();
    try { execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
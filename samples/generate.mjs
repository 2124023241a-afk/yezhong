import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// ---------------------------------------------------------------------------
// Synthetic invoice/receipt sample generator (enhanced).
// Draws invoices on a canvas in headless Edge, then applies photo-like
// degradations (rotation, paper tint, brightness, blur, noise) so the OCR
// harness tests robustness beyond ideal printed text. Writes PNGs + labels.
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
  const table = (x, y, w, rows) => {
    ctx.strokeStyle = "#333";
    ctx.strokeRect(x, y, w, 60);
    row(x + 20, y + 10, "品名");
    row(x + 500, y + 10, "数量");
    row(x + 700, y + 10, "単価");
    row(x + 920, y + 10, "金額");
    y += 60;
    for (const it of rows) {
      ctx.strokeRect(x, y, w, 70);
      row(x + 20, y + 12, it.name);
      row(x + 500, y + 12, it.qty);
      row(x + 700, y + 12, it.unit);
      row(x + 920, y + 12, it.amount);
      y += 70;
    }
    return y;
  };
  if (kind.layout === "table") {
    row(60, 60, "請求書", true);
    row(680, 60, "No. " + data.invoiceNumber);
    row(680, 120, "発行日: " + data.issueDate);
    row(680, 180, "支払期限: " + data.dueDate);
    row(60, 260, data.client + " 様");
    row(60, 400, "下記のとおりご請求申し上げます。");
    let y = table(60, 520, 1120, data.rows);
    row(60, y + 40, "小計（税抜）");
    row(980, y + 40, data.subtotal);
    row(60, y + 100, "消費税（" + data.rate + "%）");
    row(980, y + 100, data.tax);
    row(60, y + 160, "合計（税込）");
    row(980, y + 160, data.total);
    row(60, y + 260, "登録番号: " + data.reg);
    row(60, y + 320, "支払方法: 銀行振込");
    row(60, y + 380, "振込先: みずほ銀行 " + data.branch + " 普通 " + data.acct);
    row(60, y + 460, "備考: お振込のほどよろしくお願い申し上げます。");
  } else if (kind.layout === "left") {
    row(60, 60, "請求書", true);
    row(60, 140, data.issuer);
    row(60, 200, "No. " + data.invoiceNumber);
    row(60, 260, "発行日: " + data.issueDate);
    row(60, 340, data.client + " 様");
    let y = table(60, 480, 1120, data.rows);
    row(60, y + 40, "小計");
    row(980, y + 40, data.subtotal);
    row(60, y + 100, "消費税（" + data.rate + "%）");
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
  return c;
}

function degrade(src, o) {
  const w = src.width, h = src.height;
  // paper tint + rotation
  const tmp = document.createElement("canvas");
  tmp.width = w; tmp.height = h;
  const t = tmp.getContext("2d");
  t.translate(w / 2, h / 2);
  t.rotate((o.rot || 0) * Math.PI / 180);
  t.translate(-w / 2, -h / 2);
  t.fillStyle = o.paper || "#ffffff";
  t.fillRect(-w, -h, w * 2, h * 2);
  t.drawImage(src, 0, 0);
  // brightness/contrast/blur
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  const o2 = out.getContext("2d");
  const f = [];
  if (o.blur) f.push("blur(" + o.blur + "px)");
  if (o.brightness) f.push("brightness(" + o.brightness + ")");
  if (o.contrast) f.push("contrast(" + o.contrast + ")");
  o2.filter = f.join(" ") || "none";
  o2.drawImage(tmp, 0, 0);
  // noise
  if (o.noise) {
    const id = o2.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * o.noise;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    o2.putImageData(id, 0, 0);
  }
  return out;
}
`;

const S = (file, layout, data, expected, degradeOpts = {}) => ({ file, layout, data, expected, degrade: degradeOpts });

const SAMPLES = [
  S("s1-invoice-table.png", "table", { invoiceNumber: "INV-2026-0101", issueDate: "2026-08-10", dueDate: "2026-08-31", client: "株式会社青山商事", branch: "青山支店", acct: "1234567", rate: "10", rows: [{ name: "商品A", qty: "2", unit: "1,000", amount: "2,000" }, { name: "商品B", qty: "3", unit: "500", amount: "1,500" }], subtotal: "3,500", tax: "350", total: "3,850", reg: "T1234567890123" },
    { docType: "invoice", issuer: "株式会社青山商事", invoiceNumber: "INV-2026-0101", issueDate: "2026-08-10", dueDate: "2026-08-31", subtotal: "3500", tax: "350", total: "3850", registrationNumber: "T1234567890123" }),
  S("s2-receipt.png", "receipt", { receiptNumber: "R-2041", issueDate: "2026-08-12", issuer: "株式会社白川運輸", reg: "T9876543210987", itemName: "運送料", amount: "5,500", taxIncluded: "税込" },
    { docType: "receipt", issuer: "株式会社白川運輸", issueDate: "2026-08-12", amount: "5500", taxIncluded: "税込", registrationNumber: "T9876543210987", itemName: "運送料" }),
  S("s3-invoice-left.png", "left", { issuer: "テスト商事合同会社", invoiceNumber: "SH-2026-002", issueDate: "2026-08-15", dueDate: "2026-09-15", client: "株式会社サンプル工業 御中", rate: "8", rows: [{ name: "コンサルティング料", qty: "1", unit: "10,000", amount: "10,000" }], subtotal: "10,000", tax: "800", total: "10,800", reg: "T1111222233334" },
    { docType: "invoice", issuer: "テスト商事合同会社", invoiceNumber: "SH-2026-002", issueDate: "2026-08-15", subtotal: "10000", tax: "800", total: "10800", registrationNumber: "T1111222233334" }),
  S("s4-invoice-table2.png", "table", { invoiceNumber: "SK-026", issueDate: "2026-08-20", dueDate: "2026-09-10", client: "株式会社山田製作所", branch: "渋谷支店", acct: "987654", rate: "10", rows: [{ name: "部品X", qty: "5", unit: "2,000", amount: "10,000" }, { name: "部品Y", qty: "10", unit: "1,000", amount: "10,000" }], subtotal: "20,000", tax: "2,000", total: "22,000", reg: "T4444555566667" },
    { docType: "invoice", issuer: "株式会社山田製作所", invoiceNumber: "SK-026", issueDate: "2026-08-20", subtotal: "20000", tax: "2000", total: "22000", registrationNumber: "T4444555566667" }),
  S("s5-receipt-small.png", "receipt", { receiptNumber: "R-9901", issueDate: "2026-08-22", issuer: "有限会社みどり商店", reg: "", itemName: "消耗品", amount: "1,280", taxIncluded: "税込" },
    { docType: "receipt", issuer: "有限会社みどり商店", issueDate: "2026-08-22", amount: "1280", taxIncluded: "税込", itemName: "消耗品" }),
  // --- added realistic variants with photo-like degradation ---
  S("s6-invoice-rot.png", "table", { invoiceNumber: "INV-2026-0112", issueDate: "2026-09-01", dueDate: "2026-09-30", client: "株式会社東海物流", branch: "新宿支店", acct: "556677", rate: "10", rows: [{ name: "配送サービス", qty: "1", unit: "48,000", amount: "48,000" }], subtotal: "48,000", tax: "4,800", total: "52,800", reg: "T2222333344445" },
    { docType: "invoice", issuer: "株式会社東海物流", invoiceNumber: "INV-2026-0112", issueDate: "2026-09-01", dueDate: "2026-09-30", subtotal: "48000", tax: "4800", total: "52800", registrationNumber: "T2222333344445" }, { rot: 2.2, paper: "#fbf7ef", brightness: 0.98, noise: 6 }),
  S("s7-invoice-warm.png", "table", { invoiceNumber: "A-1009", issueDate: "2026-09-03", dueDate: "2026-09-28", client: "丸和商事株式会社", branch: "日本橋支店", acct: "112233", rate: "8", rows: [{ name: "事務用品", qty: "20", unit: "900", amount: "18,000" }, { name: "用紙", qty: "5", unit: "2,400", amount: "12,000" }], subtotal: "30,000", tax: "2,400", total: "32,400", reg: "T5555666677778" },
    { docType: "invoice", issuer: "丸和商事株式会社", invoiceNumber: "A-1009", issueDate: "2026-09-03", dueDate: "2026-09-28", subtotal: "30000", tax: "2400", total: "32400", registrationNumber: "T5555666677778" }, { paper: "#fdf3e0", brightness: 0.94, blur: 0.3, noise: 4 }),
  S("s8-invoice-blur.png", "left", { issuer: "株式会社アイビー企画", invoiceNumber: "IB-77", issueDate: "2026-09-05", dueDate: "2026-10-05", client: "株式会社富士商会 御中", rate: "10", rows: [{ name: "WEB制作費", qty: "1", unit: "150,000", amount: "150,000" }, { name: "保守料", qty: "1", unit: "30,000", amount: "30,000" }], subtotal: "180,000", tax: "18,000", total: "198,000", reg: "T3333444455556" },
    { docType: "invoice", issuer: "株式会社アイビー企画", invoiceNumber: "IB-77", issueDate: "2026-09-05", subtotal: "180000", tax: "18000", total: "198000", registrationNumber: "T3333444455556" }, { blur: 0.5, brightness: 0.96, noise: 5 }),
  S("s9-receipt-tilt.png", "receipt", { receiptNumber: "R-1123", issueDate: "2026-09-06", issuer: "有限会社さくら印刷", reg: "T9999888877776", itemName: "印刷代", amount: "8,800", taxIncluded: "税込" },
    { docType: "receipt", issuer: "有限会社さくら印刷", issueDate: "2026-09-06", amount: "8800", taxIncluded: "税込", registrationNumber: "T9999888877776", itemName: "印刷代" }, { rot: -1.8, paper: "#f5f1ea", brightness: 1.02, noise: 4 }),
  S("s10-invoice-dim.png", "table", { invoiceNumber: "MK-2026-15", issueDate: "2026-09-08", dueDate: "2026-10-08", client: "株式会社東都住建", branch: "池袋支店", acct: "334455", rate: "10", rows: [{ name: "設計監理料", qty: "1", unit: "220,000", amount: "220,000" }, { name: "現場打合せ", qty: "4", unit: "12,000", amount: "48,000" }], subtotal: "268,000", tax: "26,800", total: "294,800", reg: "T7777888899990" },
    { docType: "invoice", issuer: "株式会社東都住建", invoiceNumber: "MK-2026-15", issueDate: "2026-09-08", dueDate: "2026-10-08", subtotal: "268000", tax: "26800", total: "294800", registrationNumber: "T7777888899990" }, { brightness: 0.82, contrast: 1.08, paper: "#efeae2", noise: 8 }),
  S("s11-receipt-cold.png", "receipt", { receiptNumber: "R-5501", issueDate: "2026-09-09", issuer: "株式会社さくら電機", reg: "T1212121212121", itemName: "電気工事", amount: "32,400", taxIncluded: "税込" },
    { docType: "receipt", issuer: "株式会社さくら電機", issueDate: "2026-09-09", amount: "32400", taxIncluded: "税込", registrationNumber: "T1212121212121", itemName: "電気工事" }, { brightness: 1.05, contrast: 0.95, noise: 3 }),
  S("s12-invoice-many.png", "table", { invoiceNumber: "TM-0088", issueDate: "2026-09-10", dueDate: "2026-10-10", client: "株式会社みどり建設", branch: "大宮支店", acct: "778899", rate: "10", rows: [{ name: "足場組立", qty: "1", unit: "60,000", amount: "60,000" }, { name: "仮設資材", qty: "3", unit: "18,000", amount: "54,000" }, { name: "現場管理", qty: "1", unit: "25,000", amount: "25,000" }], subtotal: "139,000", tax: "13,900", total: "152,900", reg: "T3434343434343" },
    { docType: "invoice", issuer: "株式会社みどり建設", invoiceNumber: "TM-0088", issueDate: "2026-09-10", dueDate: "2026-10-10", subtotal: "139000", tax: "13900", total: "152900", registrationNumber: "T3434343434343" }, { paper: "#fbf7ef", rot: 0.8, brightness: 1.0 }),
  S("s13-receipt-warm-blur.png", "receipt", { receiptNumber: "R-6602", issueDate: "2026-09-12", issuer: "有限会社東陽企画", reg: "", itemName: "取材費", amount: "45,000", taxIncluded: "税込" },
    { docType: "receipt", issuer: "有限会社東陽企画", issueDate: "2026-09-12", amount: "45000", taxIncluded: "税込", itemName: "取材費" }, { blur: 0.6, paper: "#fdf1e6", brightness: 0.92, noise: 6 }),
  S("s14-invoice-left-rot.png", "left", { issuer: "株式会社富士設備", invoiceNumber: "F-2201", issueDate: "2026-09-13", dueDate: "2026-10-13", client: "株式会社山陽建設 御中", rate: "8", rows: [{ name: "空調メンテナンス", qty: "1", unit: "90,000", amount: "90,000" }], subtotal: "90,000", tax: "7,200", total: "97,200", reg: "T5656565656565" },
    { docType: "invoice", issuer: "株式会社富士設備", invoiceNumber: "F-2201", issueDate: "2026-09-13", subtotal: "90000", tax: "7200", total: "97200", registrationNumber: "T5656565656565" }, { rot: 2.6, paper: "#f8f4ec", brightness: 0.97, noise: 4 }),
  S("s15-receipt-amount.png", "receipt", { receiptNumber: "R-2210", issueDate: "2026-09-14", issuer: "株式会社横浜商事", reg: "T7878787878787", itemName: "備品購入", amount: "12,300", taxIncluded: "税込" },
    { docType: "receipt", issuer: "株式会社横浜商事", issueDate: "2026-09-14", amount: "12300", taxIncluded: "税込", registrationNumber: "T7878787878787", itemName: "備品購入" }, { paper: "#f2eee6", brightness: 1.03, contrast: 1.02, noise: 3 }),
  S("s16-invoice-dark.png", "table", { invoiceNumber: "N-330", issueDate: "2026-09-15", dueDate: "2026-10-15", client: "株式会社日本商事", branch: "銀座支店", acct: "990011", rate: "10", rows: [{ name: "広告掲載", qty: "1", unit: "120,000", amount: "120,000" }], subtotal: "120,000", tax: "12,000", total: "132,000", reg: "T8989898989898" },
    { docType: "invoice", issuer: "株式会社日本商事", invoiceNumber: "N-330", issueDate: "2026-09-15", dueDate: "2026-10-15", subtotal: "120000", tax: "12000", total: "132000", registrationNumber: "T8989898989898" }, { brightness: 0.78, contrast: 1.12, paper: "#eae5dc", noise: 9 }),
  S("s17-receipt-rot-blur.png", "receipt", { receiptNumber: "R-4412", issueDate: "2026-09-16", issuer: "有限会社星野印刷", reg: "", itemName: "印刷費", amount: "6,600", taxIncluded: "税込" },
    { docType: "receipt", issuer: "有限会社星野印刷", issueDate: "2026-09-16", amount: "6600", taxIncluded: "税込", itemName: "印刷費" }, { rot: -2.4, blur: 0.4, brightness: 0.95, noise: 5 }),
  S("s18-invoice-left-many.png", "left", { issuer: "株式会社タカラ物流", invoiceNumber: "TK-905", issueDate: "2026-09-17", dueDate: "2026-10-17", client: "株式会社大阪物産 御中", rate: "10", rows: [{ name: "運搬費", qty: "2", unit: "25,000", amount: "50,000" }, { name: "梱包費", qty: "1", unit: "8,000", amount: "8,000" }], subtotal: "58,000", tax: "5,800", total: "63,800", reg: "T9090909090909" },
    { docType: "invoice", issuer: "株式会社タカラ物流", invoiceNumber: "TK-905", issueDate: "2026-09-17", subtotal: "58000", tax: "5800", total: "63800", registrationNumber: "T9090909090909" }, { paper: "#fbf7ef", rot: 1.2, brightness: 1.01, noise: 4 }),
  S("s19-receipt-dim.png", "receipt", { receiptNumber: "R-7788", issueDate: "2026-09-18", issuer: "株式会社双葉商店", reg: "T1231231231231", itemName: "お茶代", amount: "3,300", taxIncluded: "税込" },
    { docType: "receipt", issuer: "株式会社双葉商店", issueDate: "2026-09-18", amount: "3300", taxIncluded: "税込", registrationNumber: "T1231231231231", itemName: "お茶代" }, { brightness: 0.84, contrast: 1.05, paper: "#efeae2", noise: 7 }),
  S("s20-invoice-table-8.png", "table", { invoiceNumber: "Y-777", issueDate: "2026-09-19", dueDate: "2026-10-19", client: "株式会社早稲田商事", branch: "高田馬場支店", acct: "445566", rate: "8", rows: [{ name: "原稿料", qty: "1", unit: "55,000", amount: "55,000" }, { name: "校正費", qty: "2", unit: "6,500", amount: "13,000" }], subtotal: "68,000", tax: "5,440", total: "73,440", reg: "T1313131313131" },
    { docType: "invoice", issuer: "株式会社早稲田商事", invoiceNumber: "Y-777", issueDate: "2026-09-19", dueDate: "2026-10-19", subtotal: "68000", tax: "5440", total: "73440", registrationNumber: "T1313131313131" }, { paper: "#fdf3e0", rot: -0.9, blur: 0.25, brightness: 0.99 }),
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
        (function(){ const s = ${JSON.stringify(sample)}; const c = makeDoc(s); const out = degrade(c, s.degrade); return JSON.stringify({ dataUrl: out.toDataURL("image/png") }); })()`,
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
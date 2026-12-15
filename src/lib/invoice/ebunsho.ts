import { saveAs } from "file-saver";
import {
  invoiceCsv,
  invoiceIssuerSummaryCsv,
  invoiceMonthSummaryCsv,
} from "./csv";
import { docTypeLabel, paymentStatusLabel, type LedgerRow, ledgerTotals } from "./ledger";
import { asciiFilename, planSourceDocuments, sha256Hex } from "./sourceDocuments";
import type { InvoiceBatch, InvoiceClient, InvoiceItem } from "./types";

const DISCLAIMER = [
  "【免責事項】",
  "本ツールは書類整理の補助ツールであり、法律・税務・会計上の助言を構成するものではありません。",
  "最終的な申告責任は利用者が負います。",
  "登録番号の確認は形式上のものであり、国税庁の公表情報を必ず確認してください。",
  "freee / Money Forward 等への取り込みは、各ソフトウェアの最新の取り込み仕様に合わせて確認してください。",
].join("\r\n");

const README = [
  "【電子帳簿保存法対応パック 読込・検索方法】",
  "",
  "1. このZIPを任意のフォルダに展開してください。",
  "2. documents/ には、書き出し時に端末内に保持していた原票ファイル（PDF/画像）を収録しています。",
  "   原票が含まれていない書類は documents/MISSING.txt に一覧があります。その場合は元の",
  "   請求書・領収書ファイルを documents/ に追加してください。",
  "3. documents-index.csv に、書類ごとの原票ファイル名・SHA-256・収録状況をまとめています。",
  "4. detail.csv に明細、summary-by-issuer.csv に発行元別、summary-by-month.csv に月別集計があります。",
  "5. 各書類には 請求書番号 または ファイル名 が記載されています。",
  "   Excelや検索ツールで detail.csv を開き、番号や発行日で対象書類を探してください。",
  "6. summary.pdf は印刷・目視確認用の概要です。",
  "7. SHA256SUMS.txt でパッケージ内ファイルの完全性を確認できます。",
  "   Windows PowerShell: Get-FileHash <ファイル名> -Algorithm SHA256",
  "   macOS/Linux: sha256sum -c SHA256SUMS.txt",
  "",
  "【保存期間】",
  "原則として保存期間は7年です。法人税法・所得税法などの法定要件により、",
  "一部の書類は異なる保存期間が定められています。必ず専門家または税務署に確認してください。",
].join("\r\n");

function truncate(text: string, max: number): string {
  const value = String(text || "");
  return value.length > max ? value.slice(0, max - 1) + "…" : value;
}

interface SummaryRow {
  docType: string;
  issuer: string;
  number: string;
  date: string;
  amount: string;
  registration: string;
  fileName: string;
}

function summaryRows(items: InvoiceItem[]): SummaryRow[] {
  return items.map((item) => ({
    docType: item.fields.docType === "receipt" ? "領収書" : item.fields.docType === "invoice" ? "請求書" : "未判定",
    issuer: item.fields.issuer,
    number: item.fields.invoiceNumber || item.fields.receiptNumber || "-",
    date: item.fields.issueDate,
    amount: item.fields.total || item.fields.amount || item.fields.subtotal || "",
    registration: item.fields.registrationNumber || "",
    fileName: item.fileName,
  }));
}

function drawPage(ctx: CanvasRenderingContext2D, width: number, height: number, rows: SummaryRow[], header: string): void {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 44px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText("業種AI 電子帳簿保存用概要", 40, 34);
  ctx.font = "24px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillStyle = "#4b5563";
  ctx.fillText(header, 40, 98);

  const colWidths = [110, 300, 210, 170, 160, 250, 390];
  const x0 = 40;
  let y = 158;
  ctx.fillStyle = "#f3f4f6";
  ctx.fillRect(x0, y, colWidths.reduce((a, b) => a + b, 0), 52);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 24px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  const labels = ["種別", "発行元", "番号", "発行日", "金額", "登録番号", "ファイル名"];
  let x = x0;
  for (let i = 0; i < labels.length; i++) {
    ctx.fillText(labels[i], x + 8, y + 12);
    x += colWidths[i];
  }
  y += 60;
  ctx.font = "22px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  for (let index = 0; index < rows.length; index++) {
    if (index % 2 === 1) {
      ctx.fillStyle = "#f9fafb";
      ctx.fillRect(x0, y, colWidths.reduce((a, b) => a + b, 0), 58);
    }
    ctx.fillStyle = "#111827";
    x = x0;
    const values = [
      rows[index].docType,
      truncate(rows[index].issuer, 16),
      truncate(rows[index].number, 14),
      rows[index].date,
      rows[index].amount,
      truncate(rows[index].registration, 17),
      truncate(rows[index].fileName, 26),
    ];
    for (let column = 0; column < values.length; column++) {
      ctx.fillText(values[column], x + 8, y + 6);
      x += colWidths[column];
    }
    y += 58;
  }

  ctx.fillStyle = "#6b7280";
  ctx.font = "18px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillText("本パッケージは書類整理の補助として作成されたものです。法律・税務・会計上の助言を構成しません。", 40, height - 62);
}

async function renderSummaryPdf(items: InvoiceItem[], header: string): Promise<ArrayBuffer> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const rows = summaryRows(items);
  const perPage = 12;
  if (!rows.length) rows.push({ docType: "-", issuer: "-", number: "-", date: "-", amount: "-", registration: "-", fileName: "-" });
  for (let start = 0; start < rows.length; start += perPage) {
    const pageRows = rows.slice(start, start + perPage);
    const canvas = document.createElement("canvas");
    canvas.width = 1680;
    canvas.height = 1190;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    drawPage(ctx, canvas.width, canvas.height, pageRows, header);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PDF render failed")), "image/png");
    });
    const image = await pdf.embedPng(new Uint8Array(await blob.arrayBuffer()));
    const page = pdf.addPage([842, 595]);
    page.drawImage(image, { x: 0, y: 0, width: 842, height: 595 });
  }
  const saved = await pdf.save();
  const buffer = new ArrayBuffer(saved.byteLength);
  new Uint8Array(buffer).set(saved);
  return buffer;
}

interface MonthlyClosePdfOptions {
  clientName: string;
  month: string;
  closedAt?: string;
}

// 事務所向け導入ガイド PDF: brand + workflow + privacy, delivered as a
// downloadable one-pager for tax accountants and bookkeeping firms.
export async function exportImportGuidePdf(): Promise<void> {
  const { PDFDocument } = await import("pdf-lib");
  const W = 1680;
  const H = 1190;
  const renderPage = (draw: (ctx: CanvasRenderingContext2D) => void): Promise<Uint8Array> => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    draw(ctx);
    return new Promise<Uint8Array>((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error("PDF render failed"));
        const pdf = await PDFDocument.create();
        const image = await pdf.embedPng(new Uint8Array(await blob.arrayBuffer()));
        const page = pdf.addPage([842, 595]);
        page.drawImage(image, { x: 0, y: 0, width: 842, height: 595 });
        const saved = await pdf.save();
        const buffer = new ArrayBuffer(saved.byteLength);
        new Uint8Array(buffer).set(saved);
        resolve(new Uint8Array(buffer));
      }, "image/png");
    });
  };
  const font = "bold 40px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  const font2 = "26px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  const font3 = "22px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  const stamp = "#a83b2c";
  const green = "#4a6345";
  const muted = "#6b7280";

  const page1 = await renderPage((ctx) => {
    ctx.fillStyle = green;
    ctx.font = font;
    ctx.textBaseline = "top";
    ctx.fillText("業種AI 導入ガイド", 60, 70);
    ctx.fillStyle = stamp;
    ctx.font = font2;
    ctx.fillText("経理の書類仕事を、標準処理は端末内で。", 60, 150);
    ctx.fillStyle = muted;
    ctx.font = font3;
    ctx.fillText("請求書・領収書の標準OCR、確認、書き出し、月次締めまでブラウザ内で実行します。", 60, 210);
    ctx.fillText("標準OCRは端末内で実行します。", 60, 248);
    ctx.fillText("外部AIを使う場合のみ、対象画像を設定先へ送信します。", 60, 282);
    const steps = [
      ["1", "書類を選ぶ", "PDF / 画像をブラウザに読み込み。複数一括対応。"],
      ["2", "端末内でOCR", "読み取りエンジンもこの端末で実行。明細行・税率も自動抽出。"],
      ["3", "確認して修正", "抽出結果を確認画面でチェック。版式は自動学習で次回から高精度。"],
      ["4", "書き出し", "freee・弥生・マネーフワード用CSV、Excel、PDF。"],
      ["5", "月次締め", "台帳を月単位で締め、月報CSV・PDFを顧客に提出。"],
    ];
    let y = 360;
    for (const [no, title, desc] of steps) {
      ctx.fillStyle = green;
      ctx.beginPath();
      ctx.arc(100, y + 22, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 24px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
      ctx.fillText(no, 90, y + 12);
      ctx.fillStyle = "#111827";
      ctx.font = font2;
      ctx.fillText(title, 150, y);
      ctx.fillStyle = muted;
      ctx.font = font3;
      ctx.fillText(desc, 150, y + 44);
      y += 130;
    }
    ctx.fillStyle = stamp;
    ctx.font = font3;
    ctx.fillText("ファイルは端末内で処理されます。ご安心してご利用ください。", 60, H - 80);
  });

  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng(new Uint8Array(page1));
  const page = pdf.addPage([842, 595]);
  page.drawImage(image, { x: 0, y: 0, width: 842, height: 595 });
  const saved = await pdf.save();
  const buffer = new ArrayBuffer(saved.byteLength);
  new Uint8Array(buffer).set(saved);
  saveAs(new Blob([buffer], { type: "application/pdf" }), "shorui-ai-intro-guide.pdf");
}

// 締め済み月報 PDF: a formal one-page monthly close report for delivery to
// the client. Reuses the same canvas + pdf-lib approach as the ebunsho pack.
export async function exportMonthlyClosePdf(rows: LedgerRow[], options: MonthlyClosePdfOptions): Promise<void> {
  const { PDFDocument } = await import("pdf-lib");
  const canvas = document.createElement("canvas");
  canvas.width = 1680;
  canvas.height = 1190;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111827";
  ctx.textBaseline = "top";
  ctx.font = "bold 44px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillText("月次締めレポート", 40, 34);
  ctx.font = "24px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillStyle = "#4b5563";
  ctx.fillText(`顧客: ${options.clientName}`, 40, 98);
  ctx.fillText(`対象月: ${options.month}`, 460, 98);
  ctx.fillText(`締め日時: ${options.closedAt || new Date().toLocaleString("ja-JP")}`, 40, 132);

  const colWidths = [170, 130, 420, 280, 260, 260];
  const x0 = 40;
  let y = 200;
  ctx.fillStyle = "#f3f4f6";
  ctx.fillRect(x0, y, colWidths.reduce((a, b) => a + b, 0), 52);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 24px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  const labels = ["日付", "種別", "発行元", "番号", "金額", "支払状況"];
  let x = x0;
  for (let i = 0; i < labels.length; i++) {
    ctx.fillText(labels[i], x + 8, y + 12);
    x += colWidths[i];
  }
  y += 60;
  ctx.font = "22px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  const maxRows = 13;
  for (let index = 0; index < Math.min(rows.length, maxRows); index++) {
    if (index % 2 === 1) {
      ctx.fillStyle = "#f9fafb";
      ctx.fillRect(x0, y, colWidths.reduce((a, b) => a + b, 0), 56);
    }
    ctx.fillStyle = "#111827";
    x = x0;
    const values = [
      rows[index].date,
      docTypeLabel(rows[index].docType),
      truncate(rows[index].issuer, 18),
      truncate(rows[index].number, 16),
      rows[index].total,
      paymentStatusLabel(rows[index].paymentStatus),
    ];
    for (let column = 0; column < values.length; column++) {
      ctx.fillText(String(values[column]), x + 8, y + 5);
      x += colWidths[column];
    }
    y += 56;
  }
  if (rows.length > maxRows) {
    ctx.fillStyle = "#6b7280";
    ctx.font = "20px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.fillText(`他 ${rows.length - maxRows} 件（CSVに全件記載されています）`, x0, y + 8);
    y += 48;
  }

  const totals = ledgerTotals(rows);
  y += 28;
  ctx.fillStyle = "#111827";
  ctx.font = "bold 26px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillText(`件数: ${totals.count}  合計金額: ¥${totals.total.toLocaleString("ja-JP")}  未入金残高: ¥${totals.unpaidTotal.toLocaleString("ja-JP")}`, x0, y);
  ctx.fillStyle = "#6b7280";
  ctx.font = "18px 'Yu Gothic UI','Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillText("本レポートは書類整理の補助として作成されたものです。法律・税務・会計上の助言を構成しません。", 40, canvas.height - 62);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PDF render failed")), "image/png");
  });
  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng(new Uint8Array(await blob.arrayBuffer()));
  const page = pdf.addPage([842, 595]);
  page.drawImage(image, { x: 0, y: 0, width: 842, height: 595 });
  const saved = await pdf.save();
  const buffer = new ArrayBuffer(saved.byteLength);
  new Uint8Array(buffer).set(saved);
  saveAs(new Blob([buffer], { type: "application/pdf" }), `monthly-close-${options.month}.pdf`);
}

export interface EbunshoExportOptions {
  items: InvoiceItem[];
  client?: InvoiceClient;
  batch?: InvoiceBatch;
  generatedAt?: string;
  /** このセッションで保持している原票ファイル（itemId -> File）。取得できる分のみ収録する。 */
  sourceFiles?: Map<string, File>;
}

export async function exportEbunshoPackage(options: EbunshoExportOptions): Promise<void> {
  const { default: JSZip } = await import("jszip");
  const generatedAt = options.generatedAt || new Date().toISOString();
  const clientName = options.client?.name || "client";
  const batchName = options.batch?.name || "batch";
  const header = `${clientName} / ${batchName} / ${generatedAt.slice(0, 10)}`;

  const files: Record<string, string> = {
    "detail.csv": invoiceCsv(options.items),
    "summary-by-issuer.csv": invoiceIssuerSummaryCsv(options.items),
    "summary-by-month.csv": invoiceMonthSummaryCsv(options.items),
    "disclaimer.txt": DISCLAIMER,
    "readme.txt": README,
  };
  const pdf = await renderSummaryPdf(options.items, header);
  const pdfBlob = new Blob([pdf], { type: "application/pdf" });

  const zip = new JSZip();
  const documents = zip.folder("documents");
  for (const [name, content] of Object.entries(files)) {
    zip.file(name, content);
  }
  zip.file("summary.pdf", pdfBlob);

  // 原票ファイルの収録。端末内に残っているものだけを対象にし、収録可否を必ず明示する。
  const plan = await planSourceDocuments(options.items, options.sourceFiles);
  for (const entry of plan.entries) {
    if (entry.file) documents?.file(entry.path.replace(/^documents\//, ""), entry.file);
  }
  documents?.file("documents-index.csv", plan.indexCsv);
  documents?.file(
    "README.txt",
    plan.missingReport
      ? "このセッションで取得できなかった原票があります。documents/MISSING.txt の一覧をご確認ください。"
      : "読み込み済みの原票はすべて収録されています。",
  );
  if (plan.missingReport) documents?.file("MISSING.txt", plan.missingReport);

  const manifest: string[] = [];
  for (const name of Object.keys(files)) {
    manifest.push(`${await sha256Hex(files[name])}  ${name}`);
  }
  manifest.push(`${await sha256Hex(pdf)}  summary.pdf`);
  manifest.push(`${await sha256Hex(await documents?.file("README.txt")?.async("string") || "")}  documents/README.txt`);
  manifest.push(`${await sha256Hex(plan.indexCsv)}  documents/documents-index.csv`);
  for (const entry of plan.entries) {
    if (entry.status === "included") manifest.push(`${entry.hash}  ${entry.path}`);
  }
  for (const line of manifest) {
    const hash = line.split("  ")[0];
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("manifest hash is invalid");
  }
  zip.file("SHA256SUMS.txt", manifest.join("\r\n") + "\r\n");

  const output = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const stamp = generatedAt.slice(0, 10).replace(/-/g, "");
  const filename = `invoice-ebunsho-${asciiFilename(clientName)}-${stamp}.zip`;
  saveAs(output, filename);
}

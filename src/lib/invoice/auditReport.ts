// 月次監査レポート（税理士・会計事務所に渡せるHTML→PDF）。
// 月次集計・勘定科目別・監査チェーン整合性・修正履歴を1枚にまとめる。
import type { InvoiceItem } from "./types";

export interface AuditReportInput {
  clientName: string;
  month: string;
  items: InvoiceItem[];
  correctionsCount: number;
  audit: { valid: number; invalid: number };
  /** レポートを出力した操作者（未設定なら空）。 */
  operator?: string;
}

function num(v: string | undefined): number {
  const n = parseInt(String(v ?? "").replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}

const yen = (n: number) => n.toLocaleString("ja-JP");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] || c));

export function buildAuditReportHtml(input: AuditReportInput): string {
  const inMonth = input.items.filter(
    (i) => (i.fields?.issueDate || "").startsWith(input.month) && (i.status === "confirmed" || i.status === "review")
  );
  const income = inMonth.filter((i) => i.fields?.direction === "income").reduce((s, i) => s + num(i.fields?.total), 0);
  const expense = inMonth.filter((i) => i.fields?.direction === "expense").reduce((s, i) => s + num(i.fields?.total), 0);
  const taxTotal = inMonth.reduce((s, i) => s + num(i.fields?.tax), 0);
  const unpaid = input.items.filter((i) => i.status === "confirmed" && i.paymentStatus !== "paid");
  const unpaidTotal = unpaid.reduce((s, i) => s + num(i.fields?.total), 0);

  const categoryMap = new Map<string, { count: number; amount: number }>();
  for (const item of inMonth) {
    const key = item.fields?.category || "未分類";
    const entry = categoryMap.get(key) || { count: 0, amount: 0 };
    entry.count++;
    entry.amount += num(item.fields?.total);
    categoryMap.set(key, entry);
  }
  const categoryRows = [...categoryMap.entries()]
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([name, v]) => `<tr><td>${esc(name)}</td><td class="num">${v.count}</td><td class="num">¥${yen(v.amount)}</td></tr>`)
    .join("");

  const auditOk = input.audit.invalid === 0;
  const generatedAt = new Date().toLocaleString("ja-JP");
  // 対象月に登場した操作者（入力者）を列挙する。誰が関与したかを説明できるようにするため。
  const operators = new Set<string>();
  for (const item of inMonth) {
    for (const event of item.auditEvents || []) {
      if (event.ts.startsWith(input.month) && event.operator) operators.add(event.operator);
    }
  }
  const operatorList = [...operators].sort();

  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
body{font-family:'Hiragino Sans','Yu Gothic',sans-serif;color:#222;font-size:12px;padding:28px;line-height:1.6}
.logo{font-size:15px;font-weight:800;color:#a83b2c;margin-bottom:4px}
h1{font-size:19px;margin:0 0 4px}.sub{color:#666;font-size:11px;margin-bottom:18px}
h2{font-size:14px;margin:18px 0 8px;border-left:4px solid #a83b2c;padding-left:8px}
table{width:100%;border-collapse:collapse;margin-bottom:8px}
th,td{border:1px solid #e5e2d9;padding:6px 8px;text-align:left;font-size:12px}
th{background:#f7f6f2;font-weight:700}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:8px 0}
.card{border:1px solid #e5e2d9;border-radius:8px;padding:8px 10px}
.card b{display:block;font-size:16px}.card span{color:#666;font-size:10.5px}
.audit-ok{color:#42614b;font-weight:700}.audit-ng{color:#ca3202;font-weight:700}
.footer{margin-top:20px;color:#888;font-size:10.5px;border-top:1px solid #eee;padding-top:10px}
</style></head><body>
<div class="logo">業種AI</div>
<h1>月次監査レポート</h1>
<div class="sub">対象: ${esc(input.clientName || "—")} ／ 対象月: ${esc(input.month)} ／ 生成日時: ${esc(generatedAt)}</div>

<h2>月次サマリー</h2>
<div class="summary">
  <div class="card"><b>${inMonth.length}</b><span>対象件数</span></div>
  <div class="card"><b>¥${yen(income)}</b><span>収入合計</span></div>
  <div class="card"><b>¥${yen(expense)}</b><span>支出合計</span></div>
  <div class="card"><b>¥${yen(taxTotal)}</b><span>消費税合計</span></div>
</div>

<h2>勘定科目別集計</h2>
<table><thead><tr><th>勘定科目</th><th class="num">件数</th><th class="num">金額</th></tr></thead>
<tbody>${categoryRows || '<tr><td colspan="3">対象データがありません</td></tr>'}</tbody></table>

<h2>未入金</h2>
<table><thead><tr><th>件数</th><th class="num">金額</th></tr></thead>
<tbody><tr><td>${unpaid.length}</td><td class="num">¥${yen(unpaidTotal)}</td></tr></tbody></table>

<h2>監査証跡の整合性</h2>
<p class="${auditOk ? "audit-ok" : "audit-ng"}">
  ${auditOk ? `整合性OK（検証済み ${input.audit.valid} 件）` : `不整合あり（${input.audit.invalid} 件）— 要確認`}
</p>
<p>修正履歴: ${input.correctionsCount} 件（すべて端末内に記録・改ざん検知可能なハッシュチェーンで保護）</p>
<p>操作者（入力者）: ${operatorList.length ? esc(operatorList.join("、")) : "未設定"}</p>
<p>出力者: ${esc(input.operator || "未設定")}</p>

<div class="footer">
このレポートは業種AIにより端末内で生成されました。レポート生成自体は外部サーバーへ送信しません。<br>
記載内容の生成元に外部AI等を使用した場合、そのデータの送信状況は利用した機能により異なります。<br>
金額・区分はOCR抽出後の確認値を基に集計しています。最終判断はご確認のうえ行ってください。
</div>
</body></html>`;
}

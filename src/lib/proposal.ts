// 顧客紹介用の一頁提案PDF（顧客タイプ別に生成する HTML）。

export type ProposalType = "accounting" | "care" | "construction" | "logistics" | "retail" | "generic";

interface ProposalContent {
  title: string;
  pain: string[];
  solve: string[];
  price: string;
}

const CONTENT: Record<ProposalType, ProposalContent> = {
  accounting: {
    title: "記帳代行・税理士事務所向け",
    pain: ["顧客から届く請求書・領収書のデータ化に時間がかかる", "顧客ごとの管理・仕訳・月次締めが手間"],
    solve: ["請求書・領収書を撮影するだけで端末内で台帳化", "仕訳CSV（freee・弥生・マネーフォワード）で会計ソフトに接続", "監査証跡（電子帳簿保存法の要件）に対応"],
    price: "事務所版 ¥30,000~/月",
  },
  care: {
    title: "介護事業所向け",
    pain: ["利用者情報の取り扱いに配慮が必要", "記録・加算チェック・請求資料の整理が負担"],
    solve: ["利用者情報・記録は標準では端末内に保存。外部連携は利用者が明示した場合のみ", "記録から加算対象を自動検出し、チェックを効率化", "利用料請求書の作成も標準処理は端末内で"],
    price: "介護ボード ¥20,000~/月",
  },
  construction: {
    title: "建設業者向け",
    pain: ["工事写真・施工日誌・検査記録の整理が現場で滞る", "請求書から会計までの流れが別々"],
    solve: ["工事台帳・写真（黒板付き）・工程表・検査記録を端末内で一元管理", "請負金額から利益も自動計算", "工事請求書→会計台帳までひとつながり"],
    price: "建設ボード ¥20,000~/月",
  },
  logistics: {
    title: "運送・物流業者向け",
    pain: ["運行記録・運賃集計・請求を月次でまとめるのが大変"],
    solve: ["運行記録（納品書OCR取込）・ドライバー/車両別集計", "燃費（km/L）も自動計算", "荷主別の運賃請求書→会計台帳へ"],
    price: "物流ボード ¥15,000~/月",
  },
  retail: {
    title: "小売・飲食店向け",
    pain: ["レシート・仕入請求書の経費整理が面倒", "月次の売上・経費の収支が見えない"],
    solve: ["レシートOCRで即経費化（消費税区分つき）", "売上と経費を記録して月次収支を自動集計", "仕入先・消費税も管理"],
    price: "小売ボード ¥5,000~/月",
  },
  generic: {
    title: "業種AI プラットフォーム",
    pain: ["書類や顧客データをサーバーに上げたくない", "5つの業種の書類を別々のシステムで管理している"],
    solve: ["標準処理は端末内。外部連携は送信先と対象データを明示", "会計・建設・介護・物流・小売をひとつのプラットフォームで", "データはあなたのもの（暗号化バックアップ・同期・セルフホストAPI）"],
    price: "業種ボード ¥5,000~/月〜",
  },
};

const REASONS = [
  ["標準処理は端末内", "書類の標準処理はブラウザ内。外部連携は利用者が明示的に選んだ場合のみ送信します"],
  ["データはあなたのもの", "暗号化バックアップ・同期・セルフホストAPIで自分で管理"],
  ["5業種をひとつに", "会計・建設・介護・物流・小売を一つのプラットフォームで"],
  ["低価格で始められる", "無料トライアル50件 + 業種ボード¥5,000~/月"],
];

export function buildProposalHtml(type: ProposalType): string {
  const c = CONTENT[type];
  const painRows = c.pain.map((p) => `<li>${p}</li>`).join("");
  const solveRows = c.solve.map((s) => `<li><b>${s}</b></li>`).join("");
  const reasonRows = REASONS.map(([t, d]) => `<div class="reason"><b>${t}</b><span>${d}</span></div>`).join("");
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
body{font-family:'Hiragino Sans','Yu Gothic',sans-serif;color:#222;font-size:12px;padding:28px;line-height:1.6}
.logo{font-size:15px;font-weight:800;color:#a83b2c;margin-bottom:16px}
h1{font-size:19px;margin:0 0 4px}.sub{color:#666;font-size:11px;margin-bottom:18px}
h2{font-size:14px;margin:18px 0 8px;border-left:4px solid #a83b2c;padding-left:8px}
ul{margin:0 0 8px;padding-left:18px}
.reasons{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px}
.reason{border:1px solid #e5e2d9;border-radius:8px;padding:8px 10px}
.reason b{display:block;font-size:12.5px}
.reason span{color:#555;font-size:11px}
.price{margin-top:16px;padding:10px 14px;background:#f7f6f2;border:1px solid #e5e2d9;border-radius:8px;font-weight:700}
.footer{margin-top:20px;color:#888;font-size:10.5px;border-top:1px solid #eee;padding-top:10px}
</style></head><body>
<div class="logo">業種AI</div>
<h1>${c.title}</h1><div class="sub">標準処理を端末内で行う業種別プラットフォーム</div>
<h2>こんなお悩みはありませんか</h2><ul>${painRows}</ul>
<h2>業種AI なら</h2><ul>${solveRows}</ul>
<h2>選ばれる理由</h2><div class="reasons">${reasonRows}</div>
<div class="price">${c.price}（無料トライアル50件）</div>
<div class="footer">業種AI（標準処理は端末内 × 業種横断 × データ主権）・この資料は端末内で生成されています</div>
</body></html>`;
}

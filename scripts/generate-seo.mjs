import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const SEO_DIR = join(ROOT, "public", "seo");

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function faqJson(p) {
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: p.faqs.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
    null,
    2
  );
}

function howToJson(p) {
  if (!p.howTo) return "";
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "HowTo",
      name: p.howTo.name,
      step: p.howTo.steps.map((text) => ({ "@type": "HowToStep", text })),
    },
    null,
    2
  );
}

function pageHtml(p) {
  const url = `%SITE_URL%/seo/${p.file}`;
  const privacyIntro = p.privacyIntro || (p.cta.includes("#/invoice")
    ? "業種AIの標準OCR・保存・帳票生成はブラウザ内で実行されます。AI高精度抽出とAI月次レポートは既定でオフで、設定して操作した場合のみ対象データを設定先へ送信します。"
    : "このツールの変換処理はブラウザ内で実行され、対象ファイルを本製品のサーバーへ自動アップロードしません。");
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="index,follow" />
    <title>${esc(p.title)}</title>
    <meta name="description" content="${esc(p.description)}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:title" content="${esc(p.title)}" />
    <meta property="og:description" content="${esc(p.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:image" content="%SITE_URL%/og-image.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(p.title)}" />
    <meta name="twitter:description" content="${esc(p.description)}" />
    <meta name="twitter:image" content="%SITE_URL%/og-image.png" />
    <script type="application/ld+json">
    ${faqJson(p)}
    </script>
    ${p.howTo ? `<script type="application/ld+json">
    ${howToJson(p)}
    </script>` : ""}
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif; background: #f4f7f5; color: #14201b; line-height: 1.65; }
      .wrap { max-width: 860px; margin: 0 auto; padding: 40px 22px 72px; }
      .top { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 34px; flex-wrap: wrap; }
      .brand { font-weight: 700; font-size: 17px; letter-spacing: 0; }
      .brand span { color: #155f45; }
      .nav a { color: #46534d; text-decoration: none; font-size: 14px; margin-left: 16px; }
      h1 { font-size: 34px; line-height: 1.15; letter-spacing: 0; margin-bottom: 14px; }
      .lead { font-size: 17px; color: #46534d; margin-bottom: 28px; }
      .cta { display: inline-block; background: #155f45; color: #fff; border-radius: 8px; padding: 12px 18px; font-weight: 600; text-decoration: none; margin-bottom: 34px; }
      section { background: #fff; border: 1px solid #d8dfdc; border-radius: 8px; padding: 22px 24px; margin-bottom: 18px; }
      h2 { font-size: 21px; letter-spacing: 0; margin-bottom: 12px; }
      p { color: #374151; margin-bottom: 10px; }
      ol, ul { margin: 10px 0 12px 22px; color: #374151; }
      li { margin-bottom: 6px; }
      code { background: #e6efe9; color: #173c2e; border-radius: 4px; padding: 1px 6px; font-size: 13px; }
      .note { background: #eaf3ee; border-left: 3px solid #155f45; padding: 12px 14px; border-radius: 4px; margin-top: 12px; }
      .faq-item { margin-bottom: 14px; }
      .faq-item strong { display: block; margin-bottom: 4px; }
      footer { margin-top: 28px; color: #6b7280; font-size: 13px; }
      footer a { color: #155f45; text-decoration: none; margin-right: 12px; }
      @media (max-width: 640px) { h1 { font-size: 27px; } .wrap { padding: 24px 16px 56px; } }
    </style>
  </head>
  <body>
    <div class="wrap">
      <header class="top">
        <div class="brand">業種<span>AI</span></div>
        <nav class="nav">
          <a href="%SITE_URL%/">すべてのツール</a>
          <a href="%SITE_URL%/#/pricing">料金</a>
        </nav>
      </header>

      <h1>${esc(p.h1)}</h1>
      <p class="lead">${esc(p.lead)}</p>
      <a class="cta" href="${esc(p.cta)}">${esc(p.ctaLabel)}</a>

      <section>
        <h2>できること</h2>
        <ul>
          ${p.bullets.map((b) => `<li>${esc(b)}</li>`).join("\n          ")}
        </ul>
      </section>

      ${p.steps ? `<section>
        <h2>${esc(p.stepsTitle || "使い方")}</h2>
        <ol>
          ${p.steps.map((s) => `<li>${esc(s)}</li>`).join("\n          ")}
        </ol>
        ${p.note ? `<div class="note">${esc(p.note)}</div>` : ""}
      </section>` : ""}

      <section>
        <h2>プライバシーとファイルの取り扱い</h2>
        <p>${esc(privacyIntro)} ${esc(p.privacy || "無料ユーザーは毎日3回のPro変換と7日間のProトライアルを利用できます。")}</p>
      </section>

      <section>
        <h2>よくある質問</h2>
        ${p.faqs.map((item) => `<div class="faq-item">
          <strong>${esc(item.q)}</strong>
          <p>${esc(item.a)}</p>
        </div>`).join("\n        ")}
      </section>${p.related ? `

      <section>
        <h2>関連するツール</h2>
        <ul>
          ${p.related.map((link) => `<li><a href="${esc(link.href)}">${esc(link.label)}</a> - ${esc(link.description)}</li>`).join("\n          ")}
        </ul>
      </section>` : ""}

      <footer>
        <a href="%SITE_URL%/">業種AI</a>
        <a href="%SITE_URL%/#/legal">利用規約・プライバシー・特定商取引法</a>
        <a href="%SITE_URL%/#/pricing">料金</a>
      </footer>
    </div>
  </body>
</html>
`;
}

const PAGES = [
  {
    file: "pdf-split-free-online.html",
    title: "PDF分割 無料｜ブラウザ内でページごとに分割（アップロード不要）",
    description: "PDFをブラウザ内でページごとに分割。各ページを個別のPDFまたはZIPでダウンロード。本製品のサーバーへアップロードしません。",
    h1: "PDFを無料でページごとに分割",
    lead: "業種AIのPDF分割ツールはブラウザ内で動作し、PDFの各ページを個別のPDFに書き出します。Proまたはトライアル中はZIPで一括ダウンロードも可能です。",
    cta: "%SITE_URL%/#/tool/split",
    ctaLabel: "PDF分割ツールを開く",
    bullets: [
      "PDFをドロップするだけでページごとに分割。",
      "各ページを個別のPDFとしてダウンロード。",
      "Pro/トライアル中はZIP一括ダウンロードに対応。",
      "このPDF分割ツールでは、PDFを本製品のサーバーへアップロードせず、ブラウザ内で処理します。",
    ],
    steps: [
      "PDF分割ツールを開き、PDFをドロップします。",
      "ページが読み込まれるまで待ちます。",
      "個別ページをダウンロードするか、ZIPで一括保存します。",
    ],
    note: "ページ数が多く、ファイルサイズが大きいPDFは読み込みに時間がかかることがあります。",
    faqs: [
      { q: "PDF分割は無料で使えますか？", a: "PDF分割は無料ツールです。Pro/トライアル中はZIP一括ダウンロードも利用できます。" },
      { q: "PDFはサーバーにアップロードされますか？", a: "このPDF分割ツールでは、PDFを本製品のサーバーへアップロードしません。処理はブラウザ内で実行されます。" },
      { q: "最大ページ数はありますか？", a: "1ファイルあたり500ページまで処理できます。上限を超える場合は分割してからお試しください。" },
    ],
  },
  {
    file: "pdf-encrypt-free-online.html",
    title: "PDFパスワード設定・解除 無料｜ブラウザ内で暗号化（アップロード不要）",
    description: "PDFにパスワードを設定、または既存のパスワードを解除。ブラウザ内で処理し、本製品のサーバーへアップロードしません。",
    h1: "PDFにパスワードを設定・解除",
    lead: "業種AIのPDF暗号化ツールはブラウザ内で動作し、PDFをパスワード保護したり、暗号化を解除したりできます。",
    cta: "%SITE_URL%/#/tool/pdfencrypt",
    ctaLabel: "PDF暗号化ツールを開く",
    bullets: [
      "PDFにパスワードを設定して保護。",
      "パスワード付きPDFの暗号化を解除。",
      "このPDF暗号化ツールでは、PDFを本製品のサーバーへアップロードせず、ブラウザ内で暗号化・解除します。",
    ],
    faqs: [
      { q: "PDF暗号化は無料で使えますか？", a: "PDF暗号化・解除はProツールです。無料ユーザーは毎日3回のPro変換と7日間のトライアルを利用できます。" },
      { q: "パスワードを忘れたPDFを解除できますか？", a: "既知のパスワードがあるPDFのみ解除できます。パスワードを忘れた場合は解除できません。" },
      { q: "ファイルはサーバーに送信されますか？", a: "このPDF暗号化ツールでは、対象PDFを本製品のサーバーへ送信しません。暗号化と解除はブラウザ内で実行されます。" },
    ],
  },
  {
    file: "excel-csv-convert-free.html",
    title: "Excel⇄CSV変換 無料｜ブラウザ内で相互変換（アップロード不要）",
    description: "XLSX、CSV、JSONをブラウザ内で相互変換。本製品のサーバーへアップロードせずに処理します。",
    h1: "Excel・CSV・JSONを相互変換",
    lead: "業種AIのExcelツールはXLSX、CSV、JSONをブラウザ内で相互変換します。会計ソフトや帳票データの整理に便利です。",
    cta: "%SITE_URL%/#/tool/excel",
    ctaLabel: "Excelツールを開く",
    bullets: [
      "XLSX / CSV / JSON を相互変換。",
      "カンマ区切りや引用符のエスケープは自動処理。",
      "このExcel変換ツールでは、対象ファイルを本製品のサーバーへアップロードせず、ブラウザ内で変換します。",
    ],
    steps: [
      "Excelツールを開き、XLSX、CSV、またはJSONをドロップします。",
      "変換先の形式を選択します。",
      "変換ボタンを押してファイルをダウンロードします。",
    ],
    faqs: [
      { q: "ExcelとCSVは無料で変換できますか？", a: "ExcelツールはProツールです。無料ユーザーは毎日3回のPro変換と7日間のトライアルを利用できます。" },
      { q: "文字コードはどうなりますか？", a: "CSVはExcelで開きやすいUTF-8 BOM付きで書き出します。必要に応じてエディタで変換してください。" },
      { q: "ファイルはサーバーに送信されますか？", a: "このExcel変換ツールでは、対象ファイルを本製品のサーバーへ送信しません。変換はブラウザ内で実行されます。" },
    ],
  },
  {
    file: "image-convert-free-online.html",
    title: "画像形式変換 無料｜PNG/JPEG/WebP/BMPをブラウザ内で変換",
    description: "PNG、JPEG、WebP、BMPをブラウザ内で相互変換。1枚ずつ、または一括で処理し、本製品のサーバーへアップロードしません。",
    h1: "画像形式をブラウザ内で変換",
    lead: "業種AIの画像変換ツールはPNG、JPEG、WebP、BMPを端末内で相互変換します。一括変換とZIPダウンロードにも対応。",
    cta: "%SITE_URL%/#/tool/imgconvert",
    ctaLabel: "画像変換ツールを開く",
    bullets: [
      "PNG、JPEG、WebP、BMP を相互変換。",
      "複数ファイルを一括で変換。",
      "Pro/トライアル中はZIP一括ダウンロードに対応。",
      "この画像変換ツールでは、対象画像を本製品のサーバーへアップロードせず、ブラウザ内で変換します。",
    ],
    steps: [
      "画像変換ツールを開き、画像をドロップします。",
      "変換先の形式を選択します。",
      "変換を実行し、ダウンロードします。",
    ],
    faqs: [
      { q: "画像変換は無料で使えますか？", a: "画像形式変換は無料ツールです。Pro/トライアル中はZIP一括ダウンロードも利用できます。" },
      { q: "変換すると画質は劣化しますか？", a: "JPEGやWebPは圧縮形式のため、設定によっては画質が変わります。PNGやBMPは可逆です。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この画像変換ツールでは、対象画像を本製品のサーバーへ送信しません。変換はブラウザ内で実行されます。" },
    ],
  },
  {
    file: "word-html-convert-free.html",
    title: "Word→HTML/TXT変換 無料｜ブラウザ内で書き出し（アップロード不要）",
    description: "Word文書をHTMLまたはテキストにブラウザ内で変換。Web公開やコンテンツ移行に便利。本製品のサーバーへアップロードしません。",
    h1: "WordをHTML・TXTに変換",
    lead: "業種AIのWord変換ツールは、Word文書をHTMLまたはプレーンテキストにブラウザ内で書き出します。",
    cta: "%SITE_URL%/#/tool/docx2html",
    ctaLabel: "Word変換ツールを開く",
    bullets: [
      "Word（.docx）をHTMLまたはTXTに書き出し。",
      "Web公開やCMS移行、テキスト抽出に便利。",
      "このWord変換ツールでは、対象文書を本製品のサーバーへアップロードせず、ブラウザ内で変換します。",
    ],
    faqs: [
      { q: "Word→HTML変換は無料ですか？", a: "WordをHTML/TXTに変換するツールは無料で利用できます。" },
      { q: "変換後のHTMLは編集できますか？", a: "ツール内でプレビューし、HTMLまたはTXTをダウンロードして編集できます。" },
      { q: "ファイルはサーバーに送信されますか？", a: "このWord変換ツールでは、対象文書を本製品のサーバーへ送信しません。変換はブラウザ内で実行されます。" },
    ],
  },
  {
    file: "pdf-table-extract-excel.html",
    title: "PDFの表をExcel抽出 無料｜ブラウザ内でテーブルを抽出",
    description: "PDF内の表を検出してExcelに抽出。ブラウザ内で処理し、本製品のサーバーへアップロードしません。",
    h1: "PDFの表をExcelに抽出",
    lead: "業種AIのPDF表抽出ツールは、PDF内の表を検出してExcel形式で書き出します。",
    cta: "%SITE_URL%/#/tool/tableextract",
    ctaLabel: "PDF表抽出ツールを開く",
    bullets: [
      "PDF内の表を自動検出。",
      "Excel（XLSX）形式でダウンロード。",
      "このPDF表抽出ツールでは、対象PDFを本製品のサーバーへアップロードせず、ブラウザ内で処理します。",
    ],
    steps: [
      "PDF表抽出ツールを開き、表を含むPDFをドロップします。",
      "表の解析が完了するまで待ちます。",
      "Excelファイルをダウンロードし、内容を確認します。",
    ],
    note: "罫線や画像で構成された複雑な表は、抽出結果が崩れることがあります。",
    faqs: [
      { q: "PDFの表抽出は無料で使えますか？", a: "PDF表抽出はProツールです。無料ユーザーは毎日3回のPro変換と7日間のトライアルを利用できます。" },
      { q: "どのような表を抽出できますか？", a: "テキストとして配置された表を中心に抽出します。スキャン画像の表はOCRが必要です。" },
      { q: "ファイルはサーバーに送信されますか？", a: "このPDF表抽出ツールでは、対象PDFを本製品のサーバーへ送信しません。抽出はブラウザ内で実行されます。" },
    ],
  },
  {
    file: "free-ocr.html",
    title: "無料OCR｜請求書・領収書・スキャンPDFをブラウザ内で文字起こし",
    description: "登録不要・アップロード不要の無料OCR。請求書や領収書の画像・PDFから、発行元・日付・金額・登録番号を端末内で抽出します。",
    h1: "請求書・領収書を無料OCRで文字起こし",
    lead: "業種AIの無料OCRはブラウザ内で動作します。請求書・領収書・スキャンした書類の画像やPDFから、発行元、日付、金額、税額、登録番号、品目などを読み取り、原票位置と信頼度を確認できます。",
    cta: "%SITE_URL%/#/ocr-free",
    ctaLabel: "無料OCRをいますぐ使う",
    bullets: [
      "登録・ログイン不要。請求書や領収書の画像・PDFを選ぶだけ。",
      "この無料OCRはブラウザ内で実行されます。会計ボードのAI高精度抽出とAI月次レポートは既定でオフです。",
      "発行元、日付、金額、税額、登録番号、品目などを抽出。",
      "抽出項目の信頼度と原票上の位置を確認できます。",
      "スマホ撮影、ドラッグ＆ドロップ、PDF取込に対応。",
    ],
    howTo: {
      name: "無料OCRで請求書・領収書を文字起こしする",
      steps: [
        "無料OCRを開き、請求書・領収書・スキャン書類を選ぶかドロップします。",
        "端末内で文字起こしと項目抽出が完了するまで待ちます。",
        "結果と信頼度を確認し、必要に応じて原文と照合します。",
      ],
    },
    steps: [
      "無料OCRを開き、請求書・領収書・スキャン書類を選ぶかドロップします。",
      "端末内で文字起こしと項目抽出が完了するまで待ちます。",
      "結果と信頼度を確認し、必要に応じて原文と照合します。",
      "継続管理が必要な場合は会計ボードで台帳化します。",
    ],
    note: "OCR結果は誤認識を含むことがあります。金額・登録番号などは必ず原票と照合してください。",
    privacy: "この無料OCRの画像・PDF・抽出テキストはブラウザ内で処理されます。会計ボードのAI高精度抽出を有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。無料OCR自体に登録やログインは不要です。",
    faqs: [
      { q: "無料OCRは登録なしで使えますか？", a: "はい。無料OCRは登録・ログインなしで利用できます。請求書・領収書の画像またはPDFを選ぶと、ブラウザ内で読み取りを開始します。" },
      { q: "画像やPDFはサーバーに送信されますか？", a: "この無料OCRでは送信しません。会計ボードでは、AI高精度抽出を有効にした場合に対象画像を、AI月次レポートを実行した場合に集計テキストを、設定したAIサービスへ送信します。" },
      { q: "どのような書類を読み取れますか？", a: "請求書・領収書・スキャンした書類の画像やPDFを対象に、発行元、日付、金額、税額、登録番号、品目などを抽出します。手書き文字や低解像度の画像は精度が下がることがあります。" },
      { q: "無料OCRと会計ボードの違いは何ですか？", a: "無料OCRはその場で文字起こしと項目確認を行うツールです。会計ボードでは、顧客・バッチ管理、台帳化、仕訳CSV、月次締め、月報作成まで継続して管理できます。" },
      { q: "読み取り結果をそのまま確定できますか？", a: "OCR結果は誤認識を含むことがあるため、金額・税額・登録番号などは原票と照合してください。会計ボードでは確認・修正・検証を行ってから確定できます。" },
    ],
    related: [
      { href: "%SITE_URL%/seo/invoice-ocr-free.html", label: "請求書OCR無料", description: "請求書をExcel・CSV・会計ソフト用データに変換" },
      { href: "%SITE_URL%/seo/receipt-ocr-free.html", label: "領収書OCR無料", description: "領収書・レシートを読み取ってCSV・Excel化" },
      { href: "%SITE_URL%/seo/invoice-ocr-excel-free.html", label: "請求書OCR Excel変換", description: "請求書をExcelやCSVに書き出し" },
    ],
  },
  {
    file: "invoice-ocr-excel-free.html",
    title: "請求書 OCR 無料｜Excel・CSVに変換（アップロード不要）",
    description: "請求書をブラウザ内で読み取り、仕入先・金額・日付などをExcel/CSV形式で書き出します。標準OCRは端末内、外部AIは任意です。",
    h1: "請求書を読み取ってExcel・CSVに変換",
    lead: "業種AIは、請求書の仕入先、請求番号、日付、金額、税額、登録番号をブラウザ内で読み取り、会計ソフトに取り込みやすい形式で書き出します。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: [
      "請求書をドロップするだけで読み取り。PDF/JPEG/PNG/WebP/BMPに対応。",
      "読み取った内容を画面で確認して修正。",
      "Excel、CSV、freee、Money Forward、kintone用CSVに書き出し。",
      "標準OCRは端末内。AI高精度抽出とAI月次レポートは既定オフで、設定・操作時のみ対象データを設定先へ送信します。",
    ],
    steps: [
      "業種AIを開き、請求書の画像またはPDFをドロップします。",
      "OCRで読み取った項目を確認し、必要なら修正します。",
      "書き出し形式を選んでダウンロードします。",
    ],
    note: "スキャン画像の画質や印影の位置によって、読み取り精度が変わることがあります。",
    faqs: [
      { q: "請求書の読み取りは無料ですか？", a: "無料ユーザーは毎月3回の成功処理と7日間のProトライアルを利用できます。業種AI Proでは無制限に処理できます。" },
      { q: "ExcelやCSVで書き出せますか？", a: "はい。Excel、CSV、freee、Money Forward、kintone用CSVなどを選べます。" },
      { q: "ファイルはアップロードされますか？", a: "この請求書OCRの標準処理とCSV/Excel生成はブラウザ内で実行され、原票を本製品のサーバーへ送信しません。AI高精度抽出を明示的に有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。" },
    ],
    related: [
      { href: "%SITE_URL%/seo/free-ocr.html", label: "無料OCRツール", description: "登録不要・端末内で請求書や領収書を文字起こし" },
      { href: "%SITE_URL%/seo/receipt-ocr-free.html", label: "領収書OCR無料", description: "領収書・レシートを読み取ってCSV・Excel化" },
    ],
  },
  {
    file: "receipt-ocr-free.html",
    title: "領収書 OCR 無料｜文字を読み取ってCSV・Excel化",
    description: "領収書をブラウザ内で読み取り、日付・金額・事業者名などをCSV/Excelに変換。標準OCRは端末内、外部AIは任意です。",
    h1: "領収書の文字を読み取ってデータ化",
    lead: "業種AIは領収書にも対応し、発行元、日付、金額、税額などを読み取って会計ソフト用CSVなどに書き出します。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "領収書を読み取る",
    bullets: [
      "領収書・レシートを読み取り、発行元/日付/金額/税額を抽出。",
      "読み取り結果を画面上で確認・修正。",
      "Excel、CSV、freee、Money Forward、kintone用CSVに書き出し。",
      "標準OCRは端末内。AI高精度抽出とAI月次レポートは既定オフで、設定・操作時のみ対象データを設定先へ送信します。",
    ],
    steps: [
      "業種AIを開き、領収書の写真またはPDFをドロップします。",
      "抽出された項目を確認し、必要に応じて修正します。",
      "書き出し形式を選んでダウンロードします。",
    ],
    faqs: [
      { q: "領収書の読み取りは無料ですか？", a: "無料ユーザーは毎月3回の成功処理と7日間のProトライアルを利用できます。" },
      { q: "レシートの写真でも読み取れますか？", a: "はい。スマホで撮影した領収書やレシートの画像に対応しています。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この領収書OCRの標準処理とCSV/Excel生成では、原票を本製品のサーバーへ送信しません。AI高精度抽出を有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。" },
    ],
    related: [
      { href: "%SITE_URL%/seo/free-ocr.html", label: "無料OCRツール", description: "登録不要・端末内で請求書や領収書を文字起こし" },
      { href: "%SITE_URL%/seo/invoice-ocr-free.html", label: "請求書OCR無料", description: "請求書をExcel・CSV・会計ソフト用データに変換" },
    ],
  },
  {
    file: "money-forward-csv-import.html",
    title: "マネーフォワード CSV取り込み 無料｜請求書・領収書をCSV化",
    description: "請求書・領収書を読み取り、マネーフォワードに取り込みやすいCSV形式で書き出します。標準OCRは端末内、外部AIは任意です。",
    h1: "マネーフォワードに取り込みやすいCSVを作る",
    lead: "業種AIは、読み取った請求書・領収書をマネーフォワード向けCSV（借方・貸方が釣り合う仕訳形式）で書き出します。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: [
      "マネーフォワードの取り込み形式に対応したCSVを書き出し。",
      "借方・貸方が釣り合う仕訳形式をプレビューで確認。",
      "標準OCRとCSV生成は端末内。AI高精度抽出とAI月次レポートは既定オフで、設定・操作時のみ対象データを設定先へ送信します。",
    ],
    steps: [
      "業種AIで請求書または領収書を読み取ります。",
      "仕訳プレビューで借方・貸方・金額を確認します。",
      "マネーフォワード用CSVをダウンロードして取り込みます。",
    ],
    faqs: [
      { q: "マネーフォワードのCSVは無料で書き出せますか？", a: "書き出しは業種AIの機能です。無料ユーザーは毎月3回の成功処理と7日間のProトライアルを利用できます。" },
      { q: "仕訳内容を確認できますか？", a: "はい。書き出し前に借方・貸方・金額をプレビューできます。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この請求書OCRの標準処理とCSV生成では、原票を本製品のサーバーへ送信しません。AI高精度抽出を有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。" },
    ],
  },
  {
    file: "kintone-csv-import.html",
    title: "kintone CSV取り込み 無料｜請求書・領収書をデータ化",
    description: "請求書・領収書を読み取り、kintoneに取り込みやすいフィールド名・データ型付きCSVで書き出します。",
    h1: "kintoneに取り込みやすい請求書・領収書CSVを作る",
    lead: "業種AIは、kintone用CSV（フィールド名行・データ型行・明細行）で書き出せるため、アプリへの取り込みを効率化できます。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: [
      "kintone用CSVをフィールド名・データ型行付きで書き出し。",
      "読み取った請求書・領収書の明細をそのままCSV化。",
      "標準OCRとCSV生成は端末内。AI高精度抽出とAI月次レポートは既定オフです。",
    ],
    steps: [
      "業種AIで請求書または領収書を読み取ります。",
      "確認画面で抽出項目を修正します。",
      "kintone用CSVをダウンロードしてアプリに取り込みます。",
    ],
    faqs: [
      { q: "kintone用CSVは無料で書き出せますか？", a: "書き出しは業種AIの機能です。無料ユーザーは毎月3回の成功処理と7日間のProトライアルを利用できます。" },
      { q: "CSVの形式はどうなっていますか？", a: "フィールド名行、データ型行、明細行を含むkintone取り込み向けの形式です。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この領収書OCRの標準処理とCSV生成では、原票を本製品のサーバーへ送信しません。AI高精度抽出を有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。" },
    ],
  },
  {
    file: "invoice-registration-lookup.html",
    title: "インボイス登録番号 照合 無料｜T+13桁をブラウザ内で確認",
    description: "適格請求書（インボイス）の登録番号形式をチェックし、国税庁のCSVとローカルで照合します。この照合処理ではファイルを本製品のサーバーへアップロードしません。",
    h1: "インボイス登録番号をブラウザ内で照合",
    lead: "業種AIは、登録番号（T+13桁）の形式チェックと、国税庁公表CSVを使ったローカル照合に対応します。登録済み・未登録・照合対象外を表示します。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: [
      "登録番号（T+13桁）の形式を自動チェック。",
      "国税庁公表CSVを読み込んでローカルで照合。",
      "登録済み・未登録・照合対象外を表示。",
      "ファイルは端末内で処理され、国税庁データも本機だけで照合されます。",
    ],
    steps: [
      "業種AIで請求書を読み取ります。",
      "登録番号の形式チェック結果を確認します。",
      "国税庁公表CSVを読み込むとローカルで照合されます。",
    ],
    faqs: [
      { q: "インボイス登録番号の照合は無料ですか？", a: "形式チェックと国税庁CSVを使ったローカル照合は業種AIの機能です。無料ユーザーは毎月3回の成功処理を利用できます。" },
      { q: "照合結果は税務判断になりますか？", a: "いいえ。結果は参考情報であり、最終確認は国税庁の公表情報を確認してください。" },
      { q: "国税庁のCSVはどこへ送信されますか？", a: "この照合処理では、読み込んだCSVを本製品のサーバーへ送信しません。照合はブラウザ内で実行されます。" },
    ],
  },
  {
    file: "electronic-bookkeeping-csv.html",
    title: "電子帳簿保存法 CSV保存 無料｜保存要件チェックリスト付き",
    description: "請求書・領収書の読み取り結果を電子帳簿保存法対応パック（CSV+PDF+検索説明+SHA-256一覧）で書き出します。",
    h1: "電子帳簿保存法対応の保存パックを作る",
    lead: "業種AIの電子帳簿保存法対応パックは、読み取ったCSVとPDFサマリー、検索方法の説明、SHA-256完全性一覧をまとめて書き出します。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: [
      "読み取った請求書・領収書をCSVとPDFサマリーで保存。",
      "検索・取り出し方法の説明書を同梱。",
      "SHA-256完全性一覧で改ざんチェックの下準備。",
      "電子帳簿パックの生成は端末内。AI高精度抽出とAI月次レポートは既定オフです。",
    ],
    steps: [
      "業種AIで対象の請求書・領収書を読み取ります。",
      "電子帳簿保存法対応パックを選択します。",
      "CSV、PDFサマリー、説明書、SHA-256一覧をダウンロードします。",
    ],
    note: "このパックは保存要件を自動保証するものではなく、整理と確認を支援する補助ツールです。",
    faqs: [
      { q: "電子帳簿保存法対応パックは無料ですか？", a: "パックの書き出しは業種AI Proの機能です。無料ユーザーは7日間のトライアルで試せます。" },
      { q: "SHA-256一覧は何に使いますか？", a: "保存ファイルの完全性チェックに使えるハッシュ一覧です。改ざん検知の準備として活用できます。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この電子帳簿パックの生成はブラウザ内で実行され、対象ファイルを本製品のサーバーへ送信しません。AI高精度抽出を有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。" },
    ],
  },
  {
    file: "invoice-creator-free.html",
    title: "請求書 作成 無料｜ブラウザ内で作ってPDF・CSVで書き出し",
    description: "請求書をブラウザ内で作成し、PDF・CSVで書き出し。明細・消費税・支払期限・振込先も設定できます。アップロード不要。",
    h1: "請求書をブラウザ内で作成",
    lead: "業種AIの請求書作成は、発行元・宛先・明細・税率・支払期限・振込先を入力してA4の請求書をプレビューし、PDFやCSVで書き出します。",
    cta: "%SITE_URL%/#/create",
    ctaLabel: "請求書作成を開く",
    howTo: {
      name: "請求書を作成してPDFで書き出す",
      steps: [
        "作成ページで発行元と宛先を入力します。",
        "明細行に品名・数量・単価・税率を入力し、支払期限を設定します。",
        "プレビューを確認してPDFまたはCSVで書き出します。",
      ],
    },
    bullets: [
      "発行元、宛先、明細、消費税、支払期限、振込先を入力してA4プレビュー。",
      "複数草稿を保存・複製・切り替えでき、自動保存されます。",
      "PDF書き出し、単草稿CSV、全草稿まとめCSVに対応。",
      "この請求書作成ツールでは、入力内容を本製品のサーバーへアップロードせず、ブラウザ内で処理します。",
    ],
    steps: [
      "作成ページを開き、発行元と宛先を入力します。",
      "明細行を追加し、数量・単価・税率・支払期限を設定します。",
      "プレビューを確認してPDFまたはCSVで書き出します。",
    ],
    faqs: [
      { q: "請求書作成は無料ですか？", a: "入力とプレビューは無料で利用できます。PDFとCSVの書き出しは業種AI Proの機能です。" },
      { q: "複数の請求書を管理できますか？", a: "はい。複数草稿を作成・複製・切り替えでき、本機に自動保存されます。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この請求書作成ツールでは、入力した請求書データを本製品のサーバーへ送信しません。作成とプレビューはブラウザ内で実行されます。" },
    ],
  },
  {
    file: "image-to-pdf-free-online.html",
    title: "画像をPDFに変換 無料｜JPEG/PNGをまとめてPDF化（アップロード不要）",
    description: "スマホで撮った画像をブラウザ内でPDFに変換。複数枚を1つのPDFにまとめられます。本製品のサーバーへアップロードしません。",
    h1: "画像をまとめてPDFに変換",
    lead: "業種AIの画像→PDFツールは、JPEG/PNG/WebP/BMPをブラウザ内で1つのPDFに結合します。領収書や書類の整理に便利です。",
    cta: "%SITE_URL%/#/tool/img2pdf",
    ctaLabel: "画像→PDFツールを開く",
    bullets: [
      "JPEG、PNG、WebP、BMPをPDFに変換。",
      "複数枚を1つのPDFにまとめて書き出し。",
      "この画像→PDFツールでは、対象画像を本製品のサーバーへアップロードせず、ブラウザ内で変換します。",
    ],
    steps: [
      "画像→PDFツールを開き、画像をドロップします。",
      "並び順や用紙設定を確認します。",
      "PDFをダウンロードします。",
    ],
    faqs: [
      { q: "画像をPDFに変換するのは無料ですか？", a: "はい。画像→PDF変換は無料で利用できます。" },
      { q: "何枚まで1つのPDFにできますか？", a: "複数枚をまとめられます。画像サイズが大きい場合は読み込みに時間がかかることがあります。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この画像→PDFツールでは、対象画像を本製品のサーバーへ送信しません。変換はブラウザ内で実行されます。" },
    ],
  },
  {
    file: "bookkeeping-invoice-ocr.html",
    title: "記帳代行・税理士事務所向け 請求書OCR｜標準OCRは端末内",
    description: "記帳代行・税理士事務所の請求書・領収書OCR。複数顧客を分離管理し、freee・弥生・マネーフワード用CSVに書き出し。標準OCRは端末内、外部AIは任意です。",
    h1: "記帳代行・税理士事務所の請求書OCR",
    lead: "毎月100枚以上の書類を処理する事務所こそ、業種AIの本領です。複数顧客の完全分離管理、バッチ処理、月次集計・回収予定表、月次締めに対応し、標準OCRと帳票処理は端末内で実行します。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: ["複数顧客を完全に分離して管理。", "1日100枚以上のバッチ処理に対応。", "月次締め・月報CSV/PDF作成。", "freee・弥生・マネーフワード用CSVに書き出し。", "標準OCRは端末内。AI高精度抽出とAI月次レポートは既定オフです。"],
    steps: ["業種AIを開き、書類をアップロードします。", "OCR結果を確認・修正します。", "会計ソフト用CSVで書き出します。"],
    sections: [
      "業種AIは、記帳代行・税理士事務所が扱う請求書・領収書をブラウザ内でOCRし、会計ソフトの取込形式で書き出します。",
      "顧客ごとにデータを分離して管理できるため、複数顧客を扱う事務所でも混同のリスクがありません。",
      "読み取り結果は確認画面でチェックでき、版式は自動学習されるため、同じ取引先の書類は次回から高精度で読み取れます。",
      "月次締めで台帳を確定し、月報CSV・PDFを顧客に提出できます。電子帳簿保存法対応パックにも対応しています。",
    ],
    faqs: [
      { q: "記帳代行業務で使えますか？", a: "はい。複数顧客の分離管理、バッチ処理、月次締めに対応しており、記帳代行・税理士事務所の業務に合わせて設計されています。" },
      { q: "ファイルはサーバーに送信されますか？", a: "この会計ボードの標準OCR・保存・書き出しはブラウザ内で実行され、原票を本製品のサーバーへ送信しません。AI高精度抽出を有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。" },
      { q: "freeeや弥生に取り込めますか？", a: "はい。freee・弥生・マネーフワード・kintone用のCSVを書き出せます。" },
    ],
  },
  {
    file: "tax-accountant-ebookkeeping.html",
    title: "税理士向け 電子帳簿保存法対応パック｜検索要件を端末内で満たす",
    description: "電子帳簿保存法の保存・検索要件に対応したパックを、ブラウザ内でワンクリック作成。CSV+PDF概要+SHA-256完全性一覧。標準OCRは端末内、外部AIは任意です。",
    h1: "税理士向け 電子帳簿保存法対応パック",
    lead: "請求書・領収書のOCR結果から、電子帳簿保存法の保存形式・検索要件を満たすパック（CSV + PDF概要 + SHA-256完全性一覧 + 読込・検索方法）をワンクリックで作成します。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: ["保存形式・検索要件・完全性を揃えたパックを生成。", "SHA-256完全性一覧で改ざん検知。", "登録番号の形式チェックと国税庁CSV照合。", "パック生成は端末内。外部AIは明示的に有効化した場合のみ利用。"],
    steps: ["業種AIで書類を読み取ります。", "コンプライアンスパネルで電子帳簿パックを書き出します。"],
    sections: [
      "電子帳簿保存法では、保存形式・検索要件・完全性の確保が求められます。業種AIの電子帳簿保存法対応パックは、これらの要件を端末内で満たします。",
      "パックには明細CSV、発行元別・月別集計、概要PDF、SHA-256完全性一覧、読込・検索方法の説明が含まれます。",
      "登録番号（T+13桁）の形式チェックと国税庁公表CSVによるローカル照合にも対応しています。",
      "保存期間の確認など法令上の判断は、専門家または税務署にご確認ください。",
    ],
    faqs: [
      { q: "電子帳簿保存法の要件を満たせますか？", a: "保存形式（電子データ）・検索要件（取引日・発行元・金額・登録番号）・完全性（SHA-256一覧）を揃えたパックを生成できます。最終的な判断は専門家にご確認ください。" },
      { q: "検索はどうやるのですか？", a: "パック内の明細CSVをExcelや検索ツールで開き、取引日・発行元・金額などで対象書類を探せます。読込・検索方法の説明も同梱されます。" },
      { q: "書類はどこに保存されますか？", a: "標準ではお客様の端末内です。パック生成はブラウザ内で実行されます。AI高精度抽出を有効にした場合は対象画像を、AI月次レポートを実行した場合は集計テキストを、設定したAIサービスへ送信します。" },
    ],
  },
  {
    file: "monthly-close-ledger.html",
    title: "月次締め・取引台帳の管理｜月報CSV・PDFを端末内で作成",
    description: "取引台帳を月単位で締め、月報CSV・PDFを自動作成。未入金残高の管理にも対応。標準OCRと帳票生成は端末内です。",
    h1: "月次締めと取引台帳の管理",
    lead: "業種AIの取引台帳は、月単位で締め処理ができます。締めると修正を防止でき、月報CSV・PDFを顧客に提出できます。",
    cta: "%SITE_URL%/#/invoice",
    ctaLabel: "業種AIを開く",
    bullets: ["取引台帳を日付・発行元・科目・支払状況で絞り込み。", "月次締めで修正を防止し帳簿を確定。", "月報CSV・PDFをワンクリック作成。", "未入金残高と回収予定表を管理。", "標準OCRと帳票生成は端末内。AI高精度抽出とAI月次レポートは既定オフです。"],
    steps: ["業種AIで書類を処理します。", "台帳で対象月を選び「この月を締める」を押します。", "月報をCSVまたはPDFで書き出します。"],
    sections: [
      "取引台帳は、日付・発行元・勘定科目・支払状況などの条件で絞り込めます。",
      "月次締めを行うと、その月の書類を修正できなくなり、帳簿を確定できます。締めを解除すれば修正も可能です。",
      "締め済みの月は、月報CSV・PDFをワンクリックで作成できます。件数・合計金額・未入金残高が自動集計されます。",
      "未入金の書類だけを絞り込んで回収予定表を書き出すこともできます。",
    ],
    faqs: [
      { q: "月次締めとは何ですか？", a: "取引台帳の対象月を確定し、その月の書類を修正できないようにする処理です。確定後に修正する場合は締めを解除します。" },
      { q: "月報はどの形式で出力できますか？", a: "CSVとPDFの両方に対応しています。顧客に提出しやすい形式で書き出せます。" },
      { q: "未入金の管理はできますか？", a: "はい。未入金の書類だけを絞り込み、回収予定表としてCSVで書き出せます。" },
    ],
  },
];

mkdirSync(SEO_DIR, { recursive: true });
for (const page of PAGES) {
  writeFileSync(join(SEO_DIR, page.file), "\uFEFF" + pageHtml(page), "utf8");
}

const seoFiles = readdirSync(SEO_DIR).filter((file) => file.endsWith(".html")).sort();
const locations = ["/", ...seoFiles.map((file) => `/seo/${file}`)];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${locations
  .map(
    (loc) => `  <url>
    <loc>%SITE_URL%${loc}</loc>
    <changefreq>monthly</changefreq>
    <priority>${loc === "/" ? "1.0" : "0.8"}</priority>
  </url>`
  )
  .join("\n")}
</urlset>
`;
writeFileSync(join(ROOT, "public", "sitemap.xml"), sitemap, "utf8");

console.log(`generated ${PAGES.length} SEO pages; sitemap has ${locations.length} URLs`);

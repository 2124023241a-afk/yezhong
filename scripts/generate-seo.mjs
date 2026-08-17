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
        <div class="brand">書類<span>AI</span></div>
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
        <p>変換はすべてブラウザ内で実行され、ファイルはサーバーにアップロードされません。${esc(p.privacy || "無料ユーザーは毎日3回のPro変換と7日間のProトライアルを利用できます。")}</p>
      </section>

      <section>
        <h2>よくある質問</h2>
        ${p.faqs.map((item) => `<div class="faq-item">
          <strong>${esc(item.q)}</strong>
          <p>${esc(item.a)}</p>
        </div>`).join("\n        ")}
      </section>

      <footer>
        <a href="%SITE_URL%/">書類AI</a>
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
    description: "PDFをブラウザ内でページごとに分割。各ページを個別のPDFまたはZIPでダウンロード。ファイルをアップロードしません。",
    h1: "PDFを無料でページごとに分割",
    lead: "書類AIのPDF分割ツールはブラウザ内で動作し、PDFの各ページを個別のPDFに書き出します。Proまたはトライアル中はZIPで一括ダウンロードも可能です。",
    cta: "%SITE_URL%/#/tool/split",
    ctaLabel: "PDF分割ツールを開く",
    bullets: [
      "PDFをドロップするだけでページごとに分割。",
      "各ページを個別のPDFとしてダウンロード。",
      "Pro/トライアル中はZIP一括ダウンロードに対応。",
      "ファイルは端末内で処理され、アップロードされません。",
    ],
    steps: [
      "PDF分割ツールを開き、PDFをドロップします。",
      "ページが読み込まれるまで待ちます。",
      "個別ページをダウンロードするか、ZIPで一括保存します。",
    ],
    note: "ページ数が多く、ファイルサイズが大きいPDFは読み込みに時間がかかることがあります。",
    faqs: [
      { q: "PDF分割は無料で使えますか？", a: "PDF分割は無料ツールです。Pro/トライアル中はZIP一括ダウンロードも利用できます。" },
      { q: "PDFはサーバーにアップロードされますか？", a: "いいえ。処理はブラウザ内で完結し、ファイルは端末から出ません。" },
      { q: "最大ページ数はありますか？", a: "1ファイルあたり500ページまで処理できます。上限を超える場合は分割してからお試しください。" },
    ],
  },
  {
    file: "pdf-encrypt-free-online.html",
    title: "PDFパスワード設定・解除 無料｜ブラウザ内で暗号化（アップロード不要）",
    description: "PDFにパスワードを設定、または既存のパスワードを解除。ブラウザ内で完結し、ファイルをアップロードしません。",
    h1: "PDFにパスワードを設定・解除",
    lead: "書類AIのPDF暗号化ツールはブラウザ内で動作し、PDFをパスワード保護したり、暗号化を解除したりできます。",
    cta: "%SITE_URL%/#/tool/pdfencrypt",
    ctaLabel: "PDF暗号化ツールを開く",
    bullets: [
      "PDFにパスワードを設定して保護。",
      "パスワード付きPDFの暗号化を解除。",
      "すべてブラウザ内で処理され、ファイルは端末から出ません。",
    ],
    faqs: [
      { q: "PDF暗号化は無料で使えますか？", a: "PDF暗号化・解除はProツールです。無料ユーザーは毎日3回のPro変換と7日間のトライアルを利用できます。" },
      { q: "パスワードを忘れたPDFを解除できますか？", a: "既知のパスワードがあるPDFのみ解除できます。パスワードを忘れた場合は解除できません。" },
      { q: "ファイルはサーバーに送信されますか？", a: "いいえ。暗号化と解除はブラウザ内で行われ、ファイルはアップロードされません。" },
    ],
  },
  {
    file: "excel-csv-convert-free.html",
    title: "Excel⇄CSV変換 無料｜ブラウザ内で相互変換（アップロード不要）",
    description: "XLSX、CSV、JSONをブラウザ内で相互変換。ファイルをアップロードせず、端末だけで処理します。",
    h1: "Excel・CSV・JSONを相互変換",
    lead: "書類AIのExcelツールはXLSX、CSV、JSONをブラウザ内で相互変換します。会計ソフトや帳票データの整理に便利です。",
    cta: "%SITE_URL%/#/tool/excel",
    ctaLabel: "Excelツールを開く",
    bullets: [
      "XLSX / CSV / JSON を相互変換。",
      "カンマ区切りや引用符のエスケープは自動処理。",
      "ファイルは端末内で処理され、アップロードされません。",
    ],
    steps: [
      "Excelツールを開き、XLSX、CSV、またはJSONをドロップします。",
      "変換先の形式を選択します。",
      "変換ボタンを押してファイルをダウンロードします。",
    ],
    faqs: [
      { q: "ExcelとCSVは無料で変換できますか？", a: "ExcelツールはProツールです。無料ユーザーは毎日3回のPro変換と7日間のトライアルを利用できます。" },
      { q: "文字コードはどうなりますか？", a: "CSVはExcelで開きやすいUTF-8 BOM付きで書き出します。必要に応じてエディタで変換してください。" },
      { q: "ファイルはサーバーに送信されますか？", a: "いいえ。変換はブラウザ内で行われ、ファイルは端末から出ません。" },
    ],
  },
  {
    file: "image-convert-free-online.html",
    title: "画像形式変換 無料｜PNG/JPEG/WebP/BMPをブラウザ内で変換",
    description: "PNG、JPEG、WebP、BMPをブラウザ内で相互変換。1枚ずつ、または一括で変換し、ファイルをアップロードしません。",
    h1: "画像形式をブラウザ内で変換",
    lead: "書類AIの画像変換ツールはPNG、JPEG、WebP、BMPを端末内で相互変換します。一括変換とZIPダウンロードにも対応。",
    cta: "%SITE_URL%/#/tool/imgconvert",
    ctaLabel: "画像変換ツールを開く",
    bullets: [
      "PNG、JPEG、WebP、BMP を相互変換。",
      "複数ファイルを一括で変換。",
      "Pro/トライアル中はZIP一括ダウンロードに対応。",
      "ファイルは端末内で処理されます。",
    ],
    steps: [
      "画像変換ツールを開き、画像をドロップします。",
      "変換先の形式を選択します。",
      "変換を実行し、ダウンロードします。",
    ],
    faqs: [
      { q: "画像変換は無料で使えますか？", a: "画像形式変換は無料ツールです。Pro/トライアル中はZIP一括ダウンロードも利用できます。" },
      { q: "変換すると画質は劣化しますか？", a: "JPEGやWebPは圧縮形式のため、設定によっては画質が変わります。PNGやBMPは可逆です。" },
      { q: "ファイルはサーバーに送信されますか？", a: "いいえ。変換はブラウザ内で行われ、ファイルは端末から出ません。" },
    ],
  },
  {
    file: "word-html-convert-free.html",
    title: "Word→HTML/TXT変換 無料｜ブラウザ内で書き出し（アップロード不要）",
    description: "Word文書をHTMLまたはテキストにブラウザ内で変換。Web公開やコンテンツ移行に便利。ファイルをアップロードしません。",
    h1: "WordをHTML・TXTに変換",
    lead: "書類AIのWord変換ツールは、Word文書をHTMLまたはプレーンテキストにブラウザ内で書き出します。",
    cta: "%SITE_URL%/#/tool/docx2html",
    ctaLabel: "Word変換ツールを開く",
    bullets: [
      "Word（.docx）をHTMLまたはTXTに書き出し。",
      "Web公開やCMS移行、テキスト抽出に便利。",
      "ファイルは端末内で処理されます。",
    ],
    faqs: [
      { q: "Word→HTML変換は無料ですか？", a: "WordをHTML/TXTに変換するツールは無料で利用できます。" },
      { q: "変換後のHTMLは編集できますか？", a: "ツール内でプレビューし、HTMLまたはTXTをダウンロードして編集できます。" },
      { q: "ファイルはサーバーに送信されますか？", a: "いいえ。変換はブラウザ内で行われ、ファイルは端末から出ません。" },
    ],
  },
  {
    file: "pdf-table-extract-excel.html",
    title: "PDFの表をExcel抽出 無料｜ブラウザ内でテーブルを抽出",
    description: "PDF内の表を検出してExcelに抽出。ブラウザ内で完結し、ファイルをアップロードしません。",
    h1: "PDFの表をExcelに抽出",
    lead: "書類AIのPDF表抽出ツールは、PDF内の表を検出してExcel形式で書き出します。",
    cta: "%SITE_URL%/#/tool/tableextract",
    ctaLabel: "PDF表抽出ツールを開く",
    bullets: [
      "PDF内の表を自動検出。",
      "Excel（XLSX）形式でダウンロード。",
      "ファイルは端末内で処理され、アップロードされません。",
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
      { q: "ファイルはサーバーに送信されますか？", a: "いいえ。抽出はブラウザ内で行われ、ファイルは端末から出ません。" },
    ],
  },
];

mkdirSync(SEO_DIR, { recursive: true });
for (const page of PAGES) {
  writeFileSync(join(SEO_DIR, page.file), pageHtml(page), "utf8");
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

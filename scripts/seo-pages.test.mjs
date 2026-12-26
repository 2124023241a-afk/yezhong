import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const publicUrl = new URL("../public/", import.meta.url);

test("free OCR landing page connects search intent to the tool", async () => {
  const html = await readFile(new URL("seo/free-ocr.html", publicUrl), "utf8");
  assert.match(html, /<link rel="canonical" href="%SITE_URL%\/seo\/free-ocr\.html" \/>/);
  assert.match(html, /href="%SITE_URL%\/#\/ocr-free"/);
  assert.match(html, /"@type": "FAQPage"/);
  assert.match(html, /"@type": "HowTo"/);
  assert.match(html, /アップロード不要/);
  assert.match(html, /この無料OCRでは送信しません/);
  assert.match(html, /請求書OCR無料/);
});

test("sitemap includes every SEO landing page", async () => {
  const seoDir = new URL("seo/", publicUrl);
  const files = (await readdir(seoDir)).filter((file) => file.endsWith(".html"));
  const sitemap = await readFile(new URL("sitemap.xml", publicUrl), "utf8");
  for (const file of files) {
    assert.ok(sitemap.includes(`%SITE_URL%/seo/${file}`), `${file} is missing from sitemap.xml`);
  }
});

test("every SEO landing page uses the current brand and required metadata", async () => {
  const seoDir = new URL("seo/", publicUrl);
  const files = (await readdir(seoDir)).filter((file) => file.endsWith(".html"));
  for (const file of files) {
    const html = await readFile(new URL(file, seoDir), "utf8");
    assert.doesNotMatch(html, /書類AI/, `${file} contains the retired brand`);
    assert.doesNotMatch(html, /InvoiceAI/, `${file} contains the retired plan brand`);
    assert.doesNotMatch(html, /業種AIの業種AI/, `${file} contains duplicated brand copy`);
    assert.match(html, /<meta name="description" content="[^"]+" \/>/, `${file} is missing a description`);
    assert.match(html, new RegExp(`<link rel="canonical" href="%SITE_URL%/seo/${file.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}" />`), `${file} is missing its canonical URL`);
    assert.match(html, /<div class="brand">業種<span>AI<\/span><\/div>/, `${file} is missing the current brand mark`);
  }
});

test("every tool has a landing page CTA", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const toolListStart = app.indexOf("const FREE_TOOLS");
  const toolListEnd = app.indexOf("const allTools");
  assert.ok(toolListStart >= 0 && toolListEnd > toolListStart, "tool definitions were not found");

  const toolIds = [...app.slice(toolListStart, toolListEnd).matchAll(/\bid:\s*'([^']+)'/g)]
    .map((match) => match[1]);
  assert.ok(toolIds.length > 0, "no tools were found in App.tsx");

  const landingByTool = {
    docx2pdf: ["word-to-pdf-without-uploading.html", "%SITE_URL%/#/tool/docx2pdf"],
    pdf2docx: ["convert-pdf-to-word-without-uploading.html", "%SITE_URL%/#/tool/pdf2docx"],
    docx2html: ["word-html-convert-free.html", "%SITE_URL%/#/tool/docx2html"],
    merge: ["merge-pdf-files-without-uploading.html", "%SITE_URL%/#/tool/merge"],
    split: ["pdf-split-free-online.html", "%SITE_URL%/#/tool/split"],
    pdf2img: ["pdf-to-images-without-uploading.html", "%SITE_URL%/#/tool/pdf2img"],
    img2pdf: ["image-to-pdf-free-online.html", "%SITE_URL%/#/tool/img2pdf"],
    imgconvert: ["image-convert-free-online.html", "%SITE_URL%/#/tool/imgconvert"],
    webimages: ["web-image-extractor.html", "%SITE_URL%/#/tool/webimages"],
    ocr: ["free-ocr.html", "%SITE_URL%/#/ocr-free"],
    watermark: ["pdf-watermark-free-online.html", "%SITE_URL%/#/tool/watermark"],
    tableextract: ["pdf-table-extract-excel.html", "%SITE_URL%/#/tool/tableextract"],
    excel: ["excel-csv-convert-free.html", "%SITE_URL%/#/tool/excel"],
    diff: ["document-diff-online.html", "%SITE_URL%/#/tool/diff"],
    compress: ["free-image-compressor-online.html", "%SITE_URL%/#/tool/compress"],
    pdfencrypt: ["pdf-encrypt-free-online.html", "%SITE_URL%/#/tool/pdfencrypt"],
  };

  for (const id of toolIds) {
    const landing = landingByTool[id];
    assert.ok(landing, `${id} has no mapped SEO landing page`);
    const [file, href] = landing;
    const html = await readFile(new URL(`seo/${file}`, publicUrl), "utf8");
    assert.ok(
      html.includes(`class="cta" href="${href}"`),
      `${file} does not link to ${href}`
    );
  }
});

test("homepage structured data prices match the billing plans", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const offers = [
    ["Pro 月額", "980"],
    ["Pro 年額", "9800"],
    ["50回パック", "1980"],
    ["Lifetime", "29800"],
  ];
  for (const [name, price] of offers) {
    assert.match(
      html,
      new RegExp(`"name": "${name}"[\\s\\S]*?"price": "${price}"`),
      `${name} has a stale structured-data price`
    );
  }
});

test("build manifest lists exactly the SEO pages that exist", async () => {
  const seoDir = new URL("seo/", publicUrl);
  const files = (await readdir(seoDir)).filter((file) => file.endsWith(".html"));
  const onDisk = new Set(files.map((file) => `seo/${file}`));

  const checkDist = await readFile(new URL("check-dist.cjs", import.meta.url), "utf8");
  const inManifest = new Set(
    [...checkDist.matchAll(/"(seo\/[^"]+\.html)"/g)].map((match) => match[1])
  );

  const missingFromManifest = [...onDisk].filter((file) => !inManifest.has(file)).sort();
  const staleInManifest = [...inManifest].filter((file) => !onDisk.has(file)).sort();

  assert.deepEqual(
    missingFromManifest,
    [],
    `these SEO pages exist but are not in check-dist.cjs REQUIRED: ${missingFromManifest.join(", ")}`
  );
  assert.deepEqual(
    staleInManifest,
    [],
    `check-dist.cjs REQUIRED lists SEO pages that no longer exist: ${staleInManifest.join(", ")}`
  );
});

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
  assert.match(html, /サーバーには送信されません/);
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
    assert.doesNotMatch(html, /業種AIの業種AI/, `${file} contains duplicated brand copy`);
    assert.match(html, /<meta name="description" content="[^"]+" \/>/, `${file} is missing a description`);
    assert.match(html, new RegExp(`<link rel="canonical" href="%SITE_URL%/seo/${file.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}" />`), `${file} is missing its canonical URL`);
    assert.match(html, /<div class="brand">業種<span>AI<\/span><\/div>/, `${file} is missing the current brand mark`);
  }
});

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

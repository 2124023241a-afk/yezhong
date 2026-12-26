import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const absolutePrivacyClaims = [
  /端末内完結/,
  /ファイルは端末から出ません/,
  /ファイルが外部へ送信されることはありません/,
  /どこにも送信されません/,
  /すべてブラウザ内で処理/,
  /本製品は完全オフライン/,
];

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("generated SEO pages keep privacy claims scoped to each tool", async () => {
  const seoDir = new URL("public/seo/", root);
  const files = (await readdir(seoDir)).filter((file) => file.endsWith(".html"));
  assert.ok(files.length > 0, "no generated SEO pages were found");

  for (const file of files) {
    const html = await readFile(new URL(file, seoDir), "utf8");
    for (const claim of absolutePrivacyClaims) {
      assert.doesNotMatch(html, claim, `${file} contains a product-wide privacy claim`);
    }
  }
});

test("SEO source preserves tool-level exceptions and AI disclosures", async () => {
  const seoSource = await source("scripts/generate-seo.mjs");
  for (const claim of absolutePrivacyClaims) {
    assert.doesNotMatch(seoSource, claim, "SEO source contains a product-wide privacy claim");
  }
  assert.match(seoSource, /この無料OCRでは送信しません/);
  assert.match(seoSource, /この照合処理では[^\n]*本製品のサーバーへ送信しません/);
  assert.match(seoSource, /AI高精度抽出とAI月次レポートは既定オフ/);
});

test("public policy pages disclose optional AI and shared-file data flows", async () => {
  const [privacy, legal] = await Promise.all([
    source("src/components/PrivacyPage.tsx"),
    source("src/components/LegalPage.tsx"),
  ]);

  for (const [name, page] of [["privacy", privacy], ["legal", legal]]) {
    assert.match(page, /AI高精度抽出/, `${name} page does not disclose AI extraction`);
    assert.match(page, /AI月次レポート/, `${name} page does not disclose the AI monthly report`);
    assert.match(page, /監査用の端末識別子/, `${name} page does not disclose the shared-file audit identifier`);
  }
});

test("shared-file implementation records the disclosed audit identifier", async () => {
  const [client, server] = await Promise.all([
    source("src/lib/sharedFiles.ts"),
    source("server/core/shared-files-core.mjs"),
  ]);
  assert.match(client, /ft-analytics-did/);
  assert.match(client, /did:/);
  assert.match(server, /uploader: actor/);
  assert.match(server, /audit_log: \[\{ action: "upload", actor, at: now \}\]/);
});

test("audit report limits its no-upload statement to report generation", async () => {
  const report = await source("src/lib/invoice/auditReport.ts");
  assert.match(report, /レポート生成自体は外部サーバーへ送信しません/);
  assert.match(report, /記載内容の生成元に外部AI等を使用した場合/);
  assert.doesNotMatch(report, /データは外部サーバーへ送信されません/);
});

test("AI extraction and monthly reports remain opt-in", async () => {
  const [cloudAi, workspace, modal] = await Promise.all([
    source("src/lib/cloudAi.ts"),
    source("src/app/invoice/InvoiceWorkspace.tsx"),
    source("src/components/AiReportModal.tsx"),
  ]);
  assert.match(cloudAi, /ユーザーが明示的に有効化した場合のみ/);
  assert.match(workspace, /if \(aiConfigRef\.current\?\.enabled\)/);
  assert.match(modal, /if \(!cfg\?\.enabled\)/);
});

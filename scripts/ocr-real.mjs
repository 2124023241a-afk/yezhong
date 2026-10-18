import { existsSync } from "node:fs";
import { resolve } from "node:path";

// 実在サンプル (BizDocVQA の日本語レシート 123 枚) に対する回帰評価。
// 画像・ラベル・OCR キャッシュは .gitignore 済みのローカル専用データなので、
// このリポジトリ単体では実行できない。手順は docs/OCR-REALITY.md を参照。
//
//   npm run ocr:real                 # 123 枚すべて（1 枚あたり数秒 + モデル読込）
//   OCR_ACC_LIMIT=5 npm run ocr:real # 等間隔に 5 枚だけ
//   OCR_ACC_CACHE=0 npm run ocr:real # キャッシュを使わず OCR からやり直す
//
// 既定値は acc, accurate(PaddleOCR), 30 秒 timeout。ocr-accuracy.mjs 本体は
// 環境変数でしか設定できないため、ここで既定を入れて委譲する。

const ROOT = resolve(import.meta.dirname, "..");
const SAMPLES_DIR = resolve(
  ROOT,
  process.env.OCR_ACC_SAMPLES || "samples/ocr/real-doc"
);

process.env.OCR_ACC_SAMPLES ||= "samples/ocr/real-doc";
process.env.OCR_ACC_ENGINE ||= "accurate";
process.env.OCR_ACC_TIMEOUT_MS ||= "30000";

if (!existsSync(SAMPLES_DIR)) {
  console.error(`実在サンプルが見つかりません: ${SAMPLES_DIR}`);
  console.error(
    "このディレクトリはローカル専用 (.gitignore) です。BizDocVQA の画像を配置し、"
  );
  console.error(
    "metadata.jsonl から node scripts/build-bizdocvqa-labels.mjs で labels.json を生成してください。"
  );
  process.exit(1);
}

await import("./ocr-accuracy.mjs");

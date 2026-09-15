# OCR 精度レポート（合成サンプル vs 実在書類）

最終更新: 2026-09-13

## 結論（要約）

| データ種別 | 件数 | 総合精度 | 判定 |
| --- | --- | --- | --- |
| 合成印刷サンプル（降質付き） | 20 | **99%** (154/156) | 良好 |
| 実在の領収書（公開 GitHub 由来） | 3 | **0%** (0/17) | **OCR エンジンの限界** |
| 請求書 PDF | 3 | 測定不可 | dev 環境で worker 読込失敗 |

**最重要の事実**: 合成サンプル（クリアな印刷フォント）では 99% だが、
実在の感熱紙レシートでは OCR テキスト自体が崩壊し 0%。両者の乖離が
そのまま「実運用での精度」ではない。

## 検証方法

- ハーネス: `npm run ocr-accuracy`（`scripts/ocr-accuracy.mjs`）
- フィールド: docType / issuer / invoiceNumber / issueDate / dueDate /
  subtotal / tax / total / registrationNumber / paymentMethod /
  amount / taxIncluded / itemName
- 合成サンプル: `samples/generate.mjs`（20 件、回転・紙色・輝度・ぼかし・ノイズ付与）
- 実在サンプル: `samples/ocr/real/`（評価目的のみ。`.gitignore` 済みで再配布しない）

### 実在領収書の出典

- `ukiajp/ReceiptAnalyzer`（GitHub 公開リポジトリ）の
  `dataset/test_images/` と `dataset/test_ground_truth/`
- 例: Enjet/ENEOS 給油レシート（T2120901029776）、業務スーパー、スシロー
- ground-truth JSON は store/date/total/invoice_number/payment_method を保持

## 実在領収書の観測

OCR 生テキスト（`samples/ocr/real/report.json`）は判読不能な文字化け:

```
*生  メリ / Ene)ぐと* / 2Q26年い aTQB 08: / 合計も ころいでの4 / \3,\OA
```

- 原因は抽出器ではなく **OCR エンジン（Tesseract）の認識不良**
- 感熱紙の点字／低コントラスト印刷に Tesseract が追随できない
- 画像前処理の追加（Otsu 二値化）を試したが改善せず（むしろ別の文字化けに変化）。
  二値化は実測で効果が無かったため**回退済み**（合成 99% を維持）

## PDF について

`ocrFileDetailed` は PDF を pdf.js でページ画像化するが、dev サーバーでは
worker の解決に失敗する（`Failed to resolve module specifier "/@vite/client"`）。
PDF 経由の精度評価は現状のハーネスでは不可（画像に変換して評価する必要）。

## 次の一手（優先度）

1. **実写向けの高精度 OCR を明示的な選択肢にする**
   既存のクラウド AI（`cloudAi.ts`、既定 OFF・明示同意）を実写で使う導線。
   ローカル Tesseract は「明瞭な印刷物」前提であることを UI で正直に示す。
2. **撮影ガイド**: 高解像度・正対・十分な明るさ・影なしを促す（実写精度に直結）。
3. **手動修正前提の UX**: 抽出失敗時も崩れない入力フロー（既に review 状態あり）。
4. **PDF OCR の修復**: worker 読込を本番ビルドで検証（dev 専用問題の切り分け）。
5. 実写真を 10〜20 件収集できれば、この表を実データで更新する（最優先の実績）。

## 再現手順

```powershell
.\.venv\Scripts\python.exe -m pytest --no-cov   # 既存テスト
npm run ocr-accuracy                            # 合成 20 件 → samples/ocr/report.json
$env:OCR_ACC_SAMPLES="samples/ocr/real"; node scripts/ocr-accuracy.mjs   # 実在 3 件
```

## 追記: PaddleOCR（PP-OCRv5 ONNX）による高精度化 — 検証成功

Tesseract の実写 0% を受け、**PaddleOCR PP-OCRv5 を onnxruntime-web で端内実行**する
方式を検証した（データは外部送信なし）。

- 実装: `src/lib/ocrPaddle.ts`（det + rec + CTC）、`scripts/ocr-paddle-poc.mjs`（検証）
- モデル取得: `node scripts/fetch-ocr-models.mjs`（hf-mirror から mobile モデルを取得）
  - PP-OCRv5 mobile det（4.6 MB）+ rec（15.8 MB）+ `ppocrv5_dict.txt`
- 結果（実在領収書 Enjet/ENEOS）:

| 項目 | 期待値 | PaddleOCR |
| --- | --- | --- |
| 日付 | 2026-01-10 | `2026年01月10日` ✓ |
| 合計 | 3104 | `￥3,104` ✓ |
| 内消費税 | 282 | `￥282` ✓ |
| 登録番号 | T2120901029776 | `T2120901029776` ✓ |
| 支払方法 | クレジット支払 | `クレジット支払` ✓ |
| 日本語長文 | — | 「本日付与されたポイントは2〜3日」「地方消費税が含まれています」等ほぼ正しく認識 |

- 処理時間: 約 14 秒/枚（server モデルの 121 秒から約 8.7 倍高速化）。
- Tesseract が全崩壊した実写レシートで、PaddleOCR は主要フィールドを正確に読めた。

### 位置づけと残課題

- 本 POC は**実験的**。製品の `ocrFileDetailed` は依然 Tesseract（合成向け）。
- 統合案: エンジン選択（高精度 PaddleOCR / 高速 Tesseract）、モデル DL 進捗 UI、失敗時の回退。
- 残課題: ①速度最適化（WebGPU/COEP 有効化・rec バッチ化）、②mobile 用辞書の厳密確認、
  ③PDF OCR の復旧、④20 枚規模での実写精度の定量評価。
- モデルは容量が大きいため `.gitignore` 済み（`public/ocr/paddle-mobile/`）。

## 実データ量化評価（BizDocVQA・実在領収書 20 枚）

データセット: `icoxfog417/biz-doc-vqa`（実在世界の日本語レシート 116 枚、CC BY-SA 4.0）。
`data/metadata.jsonl` の質問回答（登録番号・日付・合計金額 等）を正解として使用。

- ラベル変換: `node scripts/build-bizdocvqa-labels.mjs`
- 評価: `$env:PADDLE_POC_SAMPLES="samples/ocr/real-doc"; node scripts/ocr-paddle-poc.mjs`
- 対象: 20 枚（うち正解ラベルあり 14 枚）

| 指標 | 値 |
| --- | --- |
| 処理時間（PaddleOCR, mobile, ORT） | 約 0.6〜2.2 秒/枚 |
| OCR テキスト品質 | 良好（主要フィールド可読） |
| **端到端のフィールド抽出精度** | **1/14 = 7%** |

### 重要な知見: ボトルネックは OCR ではなく「抽出器」

- `total`（合計金額）が全件空 → 抽出器が請求書向けラベル（「合計（税込）」等）を前提とし、
  レシートの表記（「合計」「内税」「お買上計」等）に一致しない。
- `issueDate` は「2026年2月3日」を正しく抽出（`2026-02-03`）→ 表記揺れで MISS 判定されたものもあり、
  比較正規化（和暦／`YYYY/M/D`／`YYYY-MM-DD` の等価扱い）が不足。
- つまり **OCR を高精度化しても、帳票→フィールドの抽出規則が別途必要**。

### 次に必要な作業

1. **抽出器をレシート対応に拡張**（合計系ラベルの語彙追加、日付表記の正規化、税率混在）。
2. 比較ハーネスの正規化強化（日付・通貨・全角/半角）。
3. 116 枚全体での定量評価（現在は 20 枚・ラベル 14 枚）。

## 追記: PP-OCRv6 とコントラスト正規化（2026-09 大幅改善）

### モデル移行: PP-OCRv5 mobile → PP-OCRv6 small

| 項目 | v5 mobile | **v6 small** |
| --- | --- | --- |
| モデルサイズ | 15.8 MB | 20.2 MB |
| 実在領収書 端到端 | 23% | **55%**（53/97、+2.4 倍） |
| total（合計） | 0% | **38%** |
| issueDate | 33% | 58% |
| registrationNumber | 56% | 81% |
| 合成サンプル | — | 74%（Tesseract 99% には劣る） |

- v6 は v5_server 比で検出 +4.6% / 認識 +5.1%、ドットマトリックス文字を強化。
- **実写・感熱紙に強い**（合成のような幾何学フォントは Tesseract が優位 → 二档設計が正解）。

### 前処理: パーセンタイルコントラスト正規化（**既定 OFF**・A/B 評価済み）

- Paddle 経路には従来前処理が無かった（生画像）。
- 2%/98% パーセンタイル伸張を実装し、同一 30 枚で A/B 評価:

| 指標 | 前処理 OFF | 前処理 ON |
| --- | --- | --- |
| 総合 | **50%** | 43% |
| issueDate | 57% | 43% |
| registrationNumber | 75% | 63% |

- **結論: 一括適用は平均精度を下げる**（個別画像では改善するが、全体では逆効果）。
  → **既定は無効**。`VITE_OCR_PREPROCESS=on` で実験的に有効化可能。LUT 最適化は実装済み。
- 個別には「合言十」→「合計」の改善例あり（薄い感熱文字）。条件付き適用は将来課題。

### 残課題

1. 前処理の性能最適化（縮小後適用・Web Worker 化）
2. 前処理あり/なしの 97 枚 A/B 定量評価（現在は 1 枚での定性確認のみ）
3. 合成サンプルの v6 精度（74%）の分析（用途別の使い分けは既に UI で対応）

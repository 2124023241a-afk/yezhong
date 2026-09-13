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

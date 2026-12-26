# 開発記録・現状（業種AI）

最終更新: 2026-12-05。このファイル + `AGENTS.md` + `git log` を読めば、プロジェクトの現状と次にやるべきことが分かる。

## プロジェクト概要

- 名前: **業種AI**（旧 書類AI / InvoiceAI）— 業種別業務書類プラットフォーム
- 技術: Vite + React + TS。**標準のOCR・変換・帳票生成はブラウザ内処理**（OCR=tesseract wasm、PDF=pdf-lib/qpdf wasm）。AI、共有、同期、統計などの任意・配信設定機能は、画面で示した送信先を使用する。
- データ: IndexedDB（`ft-invoice-ai` / `ft-construction-ai` / `ft-care-ai` / `ft-logistics-ai` / `ft-retail-ai`）+ localStorage。標準処理の原票・本文・画像は製品APIへ送らず、外部連携時は `docs/PRIVACY-DATA-FLOWS.md` の範囲だけを送信する。

## プラットフォーム構成（5 ボード）

| ボード | ステータス | ルート | DB | 差別化機能 |
|---|---|---|---|---|
| 会計・記帳代行版 | 正式 | `#/invoice` | ft-invoice-ai | OCR→仕訳CSV（freee/弥生/MF/kintone）→台帳→月次締め→月報、入金消込、電子帳簿、暗号化バックアップ |
| 建設業版 | β | `#/construction` | ft-construction-ai | 工事台帳/写真/日誌/工程表/検査、請負金額→利益、見積・請求書作成、会計へ送る |
| 介護事業所版 | β | `#/care` | ft-care-ai | 利用者/記録/加算チェック（記録から加算自動検出）、利用料請求書、**端内プライバシー約束** |
| 物流・運送版 | β | `#/logistics` | ft-logistics-ai | 車両/運行記録（OCR納品書取込）、ドライバー別・車両別集計、運賃請求書 |
| 小売・飲食経費版 | β | `#/retail` | ft-retail-ai | 経費台帳（レシートOCR）、消費税区分、仕入先補完、月別推移、会計へ送る |

- 全ボード: 無料トライアル50件 → 硬ゲート → 正式プラン。Creem の商品 ID を
  `CREEM_BOARD_PRODUCT_IDS` に割り当て、License 検証で返った `boards` だけを端末へキャッシュする。
  旧 `ft-board-subs` のローカルフラグは購入証明として扱わない。
- ボード追加 = `src/config/boards.ts` に1エントリ（core は不変）。routeForBoard / 業種メニュー / 価格ページ / 検索が自動対応。

## 技術・UX の重要前提（踏まないと壊れる）

1. **CSS 中和ルール**: `design-v2.css` 末尾に「旧グローバル button 規則の中和」ブロックあり（`button, button:where(...)` + `!important` で全ボタンをリセット）。**ボタン系 CSS は個別クラスで `!important` + 高特異度で復元**しないと効かない。`:where()` 使用で中和は低特異度にしてある。
2. **旧 CSS 3 枚**（index.css/japan.css/design.css）と `design-v2.css`（最後に読み込み）が共存。**新スタイルは design-v2.css に追記**。旧ファイルの通配 `button:not(...)` が競合の元（中和で封じた）。
3. **永続化**: ボードは `useDebouncedPersist`（`src/lib/useDebouncedPersist.ts`、コレクション毎タイマー + unmount flush）。会計版は `useDebouncedPersist`（400ms）。**共有タイマーで複数コレクションをまとめない**こと。
4. **削除 = ソフト削除**（`deletedAt` マーク）→ ゴミ箱（`RecycleBin`）で復元/完全削除。全ボード対応。
5. **CSV 出力**は式注入防止（`=+-@` 前置き `'`）。`csvCell` ヘルパーを使う。
6. **IndexedDB ロード**は `sanitizeArray`/`hasStringId` でバリデーション（壊れたデータで落ちない）。
7. **トップナビ**: ホーム/作成/業種（全ボード統一ドロップダウン）/プラン。業種AI 単独リンクは廃止（全ボード対等）。
8. ブランド: ロゴ「業」、会計ボード「会」。SEO/manifest は「業種AI」。

## 検証コマンド（AGENTS.md 参照、全部 green を維持）

```bash
npm run lint && npm test && npm run build
npm run test:e2e && npm run test:e2e:pricing && npm run test:e2e:boards && npm run test:e2e:data-safety
npm run ui-audit:deep && npm run seo-audit
npm run ocr-accuracy   # サンプルOCR精度（samples/ocr に labels.json 必要）
```

`npm run verify:full` は上記のうち `ocr-accuracy` 以外を一括実行する。`npm run verify:launch` は `ocr-accuracy` まで含む（要 `labels.json`）。

## 最近の開発テーマ（git log 参照）

- ボード垂直化（建設:状態/進捗/工程/検査、介護:加算検出/一括、物流:今日/ドライバー/車両、小売:月次/推移/税率）
- クロスボード連携（建設/物流/小売→会計台帳、科目自動付与）、グローバル検索、ゴミ箱、OCR取込
- 入金消込（銀行CSV照合）、エコシステム（ボード購読ペイウォール、プライバシー約束）
- リブランド 業種AI + 統合（ホーム重複削除、業種テンプレートを作成に統合）
- 業務フロー最適化（月次締めパック・定期請求・バッチ会計送信・クイック入力・各ボード月報）
- 品質: CI（GitHub Actions）/ README 刷新 / 単体テスト 298件（監査チェーン・銀行CSV・仕訳・帳簿・License/課金クライアント・OCRメトリクス）
- 実サンプルOCR評価: BizDocVQA 実レシートを 97→123 枚へ拡張（`購入品目`→`itemName` ラベル追加）。
  小売判定を `对象`/`象` 誤読・`小計額`・分割/欠落した登録番号・登録番号なしのクレジット売上まで広げて
  docType は 93%（114/123）へ。加えて見出しラベルを持たないレシート本文から最上段の品目を
  推定する規則を追加し、itemName は 0/26 から 4/26 へ改善。詳細と未解決項目は `docs/OCR-REALITY.md`。
- OCR 実認識信頼度を復旧: PP-OCRv6 rec の Softmax 済み出力へ二重 Softmax を掛けていたため
  全行 0 だった問題を修正。行単位の信頼度フィルタは itemName に無効と実測して不採用とし、
  文書平均 80 未満を撮り直し/確認の警告に使う。実在 123 枚の回帰評価は `npm run ocr:real` に固定した。
- 低信頼・低画質の単件を詳細画面から「高精度で再読取り」できる導線を追加（`shouldOfferAccurateRetry`）。
  accurate(PaddleOCR) をその 1 件だけに適用し、グローバル設定は不変。各帳票は使用 engine を
  `InvoiceItem.ocrEngine` に記録。再読取り失敗時は元の review 結果を保持し error へ落とさない。
  詳細は `docs/OCR-REALITY.md`。
- 展示準備: 全ページ共通の「データ管理」入口から、5ボードの暗号化バックアップ・復元、
  端末容量、永続ストレージ状態を確認できるようにした。Vite 6.4.6 / DOMPurify 3.5.1 へ更新し、
  full audit と production audit の両方を 0 vulnerabilities に戻した。

## 次にやること（優先順）

1. **本番決済**: `docs/CREEM-SETUP.md` 参照。Creem 商品/キー設定 → 実商品 ID を
   `CREEM_BOARD_PRODUCT_IDS` に登録し、Test Mode で購入→License→台解放まで確認する。
2. **ドメイン + デプロイ**: `docs/GO-LIVE.md`。`dist/` を静的ホスト（+SSL）。SITE_URL は index.html の `%SITE_URL%`。
3. **無料OCR 導線 + SEO**: 無登録で即データ化できる無料ツールとして導線化、業界キーワードページ拡充。
4. **実サンプル精度**: 実レシート 123 枚は `npm run ocr:real` で再評価可能
   （`docs/OCR-REALITY.md`）。`itemName` は 4/26 に留まり、行単位の信頼度フィルタは
   無効と実測済み。次は商品辞書照合と条件付き画像前処理を、過学習を避けて検証する。
5. **JIIMA 電子帳簿認証準備**（実績/信頼、購入可能な認証）。

## 補足

- 過去に Revert した施策（2a2eaef: ヘッダー業種メニュー/フッターボードリンク/ヒーローバッジ/パンくず/赤枠）がある。方針転換で戻したが、実装パターンは git から参照可能。
- サーバー: 4173 は `node server.cjs`（要 build + ハードリフレッシュ、SW キャッシュ版 ft-v8）。

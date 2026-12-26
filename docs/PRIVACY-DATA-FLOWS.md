# 業種AI 機能別データフロー

最終更新: 2026-10-29

本書は、業種AI が扱うデータの送信先と保持境界を機能単位で整理した実装資料です。
公開ページ（`/#/privacy`、`/#/legal`）、`docs/SECURITY.md`、`docs/compliance/privacy-ops.md` と
同じ内容を維持してください。法令上の最終判断は、専門家に確認してください。

## 基本原則

- 標準のOCR・変換・帳票生成・監査レポート生成は、ブラウザ内で実行します。
- 標準処理でも、アプリ本体とOCR言語資産は配信元から取得します。
- AI、社内共有、WebDAV、セルフホストAPI、改善メタデータ、利用統計は、任意機能または配信設定です。
- 外部送信がある機能は、利用前または操作時に、対象データと送信先を画面で示します。
- 外部サービス側の保持・削除・再委託は、その事業者または組織の設定に従います。

## 機能別一覧

| 機能 | 既定状態 | 実行条件 | 送信するデータ | 送信先 | 主な実装 | 保持・削除の境界 |
| --- | --- | --- | --- | --- | --- | --- |
| 標準OCR・変換・帳票生成 | 有効 | 利用者がファイルを選択 | 標準処理の本文・画像は製品APIへ送らない | ブラウザ内。OCR資産は静的配信元 | `src/lib/ocrPaddle.ts`, `src/utils/converters.ts`, `src/app/invoice/` | ブラウザ保存は利用者が削除するまで。サイトデータ消去・端末故障で失われる |
| AI高精度抽出 | オフ | 設定済みAIで対象画像を処理 | 対象画像、抽出指示 | 利用者が設定したOpenAI互換API | `src/lib/cloudAi.ts`, `src/app/invoice/InvoiceWorkspace.tsx` | AI事業者の規約・設定に依存。本製品は即時削除を保証しない |
| AI月次レポート | オフ相当（設定が必要） | 月次レポート生成を実行 | 対象月、取引件数、収入、支出、未収件数、生成指示 | 利用者が設定したOpenAI互換API | `src/app/invoice/InvoiceWorkspace.tsx`, `src/components/AiReportModal.tsx`, `src/lib/cloudAi.ts` | AI事業者の規約・設定に依存 |
| 社内ファイル共有 | 手動操作 | 共有を選択 | ファイル本体、会社名、部署名、ファイル名、MIME種類、サイズ、監査用端末識別子 | `/api/shared-files` 経由で設定済みSupabaseのストレージ・監査テーブル | `src/lib/sharedFiles.ts`, `server/core/shared-files-core.mjs` | 組織・Supabaseの保存設定と削除運用に依存。共有UI/APIから削除可能 |
| WebDAVバックアップ | 未設定 | 接続設定後に同期 | AES-GCM暗号化済みバックアップ、WebDAV認証情報 | 利用者が指定したWebDAV | `src/lib/syncWebdav.ts`, `src/components/SyncModal.tsx` | 送信先の保持・削除に依存。復号パスワードは送信データに含めない |
| セルフホストAPI同期 | 未設定 | APIを設定して同期 | 台帳等の業務データ | 利用者が指定したAPI | `src/lib/apiSync.ts`, `src/components/ApiSyncModal.tsx` | 送信先の保持・削除に依存。原票画像のBase64は含めない |
| 改善メタデータ | オフ | 明示同意と送信操作 | 版式種別、修正フィールド名等の最小情報 | 設定済みメタデータAPI | `src/lib/invoice/metadata.ts`, `src/app/invoice/InvoiceWorkspace.tsx` | 保存期限と削除方法を本番設定で確定する。本文・画像・抽出全文は対象外 |
| 匿名利用統計 | 配信設定に依存 | `VITE_ANALYTICS_ENABLED=1` 等 | 匿名端末ID、画面・操作イベント | 設定済み統計API | `src/lib/analytics.ts` | 本番の統計基盤で保存期限と削除方法を定める。文書本文・画像は対象外 |
| License検証 | 有効化・検証時 | キー入力、起動時検証 | Licenseキー、デバイスインスタンス情報 | `/api/license`、Creem | `src/lib/license.ts`, `server/core/license-core.mjs` | 契約・法令・Creemの保存方針に従う |
| 決済 | 購入時 | チェックアウト | 購入者メール、商品、注文・決済情報 | Creemのホスト型チェックアウト/API | `src/config/billing.ts`, `src/components/PricingPage.tsx` | Creemの契約・税務・返金方針に従う。カード情報は本製品を通らない |
| OCR資産・アプリ配信 | 有効 | ページ表示、OCR初回利用 | IP、リクエスト時刻等の通常の配信ログ | 静的ホスティング事業者 | `scripts/fetch-ocr-models.mjs`, `vite.config.ts`, `server.cjs` | ホスティングのログ設定に従う。完全オフライン動作ではない |
| サーバーログ | 有効 | API・静的配信へのアクセス | IP、時刻、経路、エラー識別子等 | ホスティング/API基盤 | `server.cjs`, `server/core/` | 目標30日。ログ基盤の実設定は公開前に確認する |

## 外部送信の確認ポイント

1. AI高精度抽出とAI月次レポートは、画像とテキストの両方を区別して説明する。
2. 社内ファイル共有は、ファイル本体だけでなく、組織名・部署名・ファイルメタデータ・監査用端末識別子も説明する。
3. WebDAVは暗号化済みバックアップを送るが、接続先の保持・削除は保証しない。
4. セルフホストAPIは台帳データを送るが、原票画像のBase64は含めない。
5. 匿名統計と改善メタデータは既定状態・配信設定・保存期限を確認する。
6. 標準処理の説明には「ブラウザ内」と限定し、「すべての処理」「どこにも送信しない」と広げない。

## 変更時のチェック

- 新しい外部APIや送信項目を追加したら、この表と公開ページを同じ変更で更新する。
- 既定値を変更したら、プライバシーページ、法律ページ、環境変数サンプル、リリースチェックを更新する。
- 新しいベンダーを追加したら、`docs/compliance/privacy-ops.md` の再委託先・保存期間・跨境移転を更新する。
- `npm test` を実行し、`scripts/privacy-copy.test.mjs` の文言回帰を確認する。

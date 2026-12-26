# 業種AI（GyoshuAI）

> **業種別業務書類プラットフォーム — 標準処理はブラウザ内、外部連携は明示**
>
> 会計・建設・介護・物流・小売の業務書類を、一つのプラットフォームで処理。
> 標準のOCR・変換・帳票生成はブラウザ内で実行します。AI、社内共有、WebDAV、
> セルフホストAPIなどの任意機能は、送信データと送信先を機能ごとに明示します。

[![CI](https://github.com/2124023241a-afk/yezhong/actions/workflows/ci.yml/badge.svg)](https://github.com/2124023241a-afk/yezhong/actions/workflows/ci.yml)

---

## なぜ業種AIか（選ばれる理由）

- **標準処理は端末内** — 請求書・領収書の標準OCR・変換・帳票生成はブラウザ内で実行します。外部AI等は利用前に送信範囲を表示します
- **データはあなたのもの** — 暗号化バックアップ（AES-GCM）・WebDAV同期・セルフホストAPIでデータを自己管理
- **5業種をひとつに** — 会計・建設・介護・物流・小売を1つのプラットフォームで、データもつながる
- **低価格** — 標準処理を端末側で行う設計によりサーバー負荷を抑えます。無料トライアル50件 + 業種ボード¥5,000~/月

---

## 機能マトリクス（5ボード）

| ボード | ルート | 主な機能 |
|---|---|---|
| **会計・記帳代行版** | `/#/invoice` | 請求書/領収書OCR→台帳→仕訳CSV（freee/弥生/MF/kintone）→月次締め・月報→入金消込（銀行CSV/API照合）→勘定科目マスタ・仕訳プレビュー→監査証跡（SHA-256ハッシュチェーン）→電子帳簿・暗号化バックアップ→AI高精度抽出（任意） |
| **建設業版** | `/#/construction` | 工事台账・写真（黒板合成）・施工日誌・工程表・検査記録・請負金額→利益・見積/請求書→会計台帳へ一括送信・工事月報CSV |
| **介護事業所版** | `/#/care` | 利用者台账・ケア記録（定型文テンプレ）・記録から加算を自動検出→一括チェック・利用料請求書・**プライバシー境界の明示** |
| **物流・運送版** | `/#/logistics` | 車両台账・運行記録（納品書OCR取込）・ドライバー/車両別集計・燃費（km/L）・ドライバー日報PDF・運賃請求書 |
| **小売・飲食経費版** | `/#/retail` | 経費台账（レシートOCR・消費税区分・仕入先補完）・売上台帳・月次収支・月別推移 |

**プラットフォーム共通**: 無料OCRランディング（登録不要・標準OCRは端末内）/ グローバル検索 / ゴミ箱（復元）/ 全ボード暗号化バックアップ+14日リマインド / WebDAV同期 / セルフホストREST API / ボード購読ペイウォール / 提案PDF生成

---

## 技術ハイライト

- **標準処理はブラウザ内** — OCR（Tesseract.js wasm）、PDF（pdf-lib/qpdf wasm）、帳票生成を端末内で実行
- **IndexedDB 永続化**（5ボード分離）+ ソフト削除・ゴミ箱
- **AES-GCM + PBKDF2 暗号化バックアップ**（SHA-256監査チェーン含む）
- **WebDAV 暗号化同期**（複数端末）、**セルフホストAPI**（取引先/BI向けCSV公開、銀行明細取込）
- **任意のAI API**（OpenAI互換）による画像の高精度抽出・月次レポート生成（いずれも既定オフ）
- PWA（サービスワーカー・オフライン）、日本語ロックUI

---

## アーキテクチャ

```
Browser（端内）─ IndexedDB ×5 ─ OCR/PDF/暗号化 ──── 選択的に ──── セルフホストサーバー
   │                                                      ├─ WebDAV同期（暗号化）
   │                                                      ├─ REST API（CSV公開・銀行取込）
   └── server.cjs（静的配信 + license/analytics API）
```

詳細: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) / [docs/DEVLOG.md](docs/DEVLOG.md)

---

## クイックスタート

```bash
npm install        # 依存関係
npm run dev        # Vite dev server（HMR, ポート5173）
npm run build      # tsc -b && vite build → dist/
node server.cjs    # 本番静的サーバー（ポート4173, dist/ を配信）
```

## 検証

```bash
npm run lint       # oxlint（0 warnings）
npm test           # ユニットテスト（node --test, 100+ tests）
npm run build      # 型チェック + ビルド
npm run test:e2e   # headless Edge E2E（invoice workspace）
npm run test:e2e:pricing
npm run ocr-accuracy  # フィールド抽出精度（samples/ocr + labels.json）
```

---

## ドキュメント

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — リポジトリ構成・設計
- [docs/DEVLOG.md](docs/DEVLOG.md) — 開発記録・現状・次にやること
- [docs/PLATFORM-MODULES.md](docs/PLATFORM-MODULES.md) — プラットフォーム構成
- [docs/COMPETITIVE-ANALYSIS.md](docs/COMPETITIVE-ANALYSIS.md) — 競合分析
- [docs/JIIMA-READINESS.md](docs/JIIMA-READINESS.md) — 電子帳簿保存法 認証対応チェックリスト
- [docs/PRIVACY-DATA-FLOWS.md](docs/PRIVACY-DATA-FLOWS.md) — 機能別の送信データ・送信先・保持境界
- [docs/CREEM-SETUP.md](docs/CREEM-SETUP.md) — 決済・ライセンス設定
- [docs/GO-LIVE.md](docs/GO-LIVE.md) — 本番公開

---

## ライセンス

プライベートリポジトリ（ライセンス未指定）。変換されるファイルの所有権はユーザーに帰属します。

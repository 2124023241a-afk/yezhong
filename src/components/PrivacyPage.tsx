import {
  CloudUpload,
  FileDown,
  Lock,
  MonitorCheck,
  RefreshCw,
  Server,
  Share2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAppLocale } from "./useAppLocale";

// ブランドの中核ページ。業種AIのプライバシー・品質の約束を明文化する。
export default function PrivacyPage() {
  const { t } = useAppLocale();
  const updated = "2026年10月29日";

  return (
    <div className="privacy-page">
      <section className="privacy-hero">
        <span className="privacy-kicker"><ShieldCheck size={14} /> プライバシー宣言</span>
        <h2>標準の変換・OCRは、<br />端末内で。</h2>
        <p>
          請求書・領収書の標準処理はブラウザ内で完結します。外部AIや社内共有などの任意機能は、
          利用する前に、送信されるデータと送信先を明示します。
        </p>
      </section>

      <section className="privacy-grid">
        <div className="privacy-card">
          <span className="privacy-card-icon"><MonitorCheck size={16} /></span>
          <h3>標準処理は端末内</h3>
          <p>
            標準のOCR・変換では、書類を業種AIのサーバーへアップロードしません。ファイルは
            ブラウザのメモリ上で処理され、結果は端末内（IndexedDB / ローカルストレージ）に保存されます。
          </p>
        </div>
        <div className="privacy-card">
          <span className="privacy-card-icon"><Lock size={16} /></span>
          <h3>暗号化バックアップ</h3>
          <p>
            端末を変える場合は、AES-256-GCM + PBKDF2（10万回ストレッチ）で暗号化した
            バックアップを書き出せます。WebDAVへ置く場合も暗号化済みデータのみを送信し、
            バックアップの復号パスワードは送信データに含めません。WebDAVのログイン情報は、
            接続先の認証にのみ使用します。
          </p>
        </div>
        <div className="privacy-card">
          <span className="privacy-card-icon"><RefreshCw size={16} /></span>
          <h3>学習に使われない</h3>
          <p>
            業種AIは、利用者の書類データを自社のモデル学習・分析に使用しません。版式の学習は
            端末内で完結します。外部AIを有効にした場合のデータ利用条件は、選択したAIサービスに従います。
          </p>
        </div>
      </section>

      <section className="privacy-flow">
        <h3>データの行方</h3>
        <div className="privacy-flow-steps">
          <div><span className="privacy-flow-step">1</span><strong>書類を選ぶ</strong><small>PDF / 画像をブラウザに読み込む</small></div>
          <div><span className="privacy-flow-step">2</span><strong>端末内でOCR</strong><small>読み取りエンジンもこの端末で実行</small></div>
          <div><span className="privacy-flow-step">3</span><strong>端末内に保存</strong><small>IndexedDBに保存（標準ではクラウド同期なし）</small></div>
          <div><span className="privacy-flow-step">4</span><strong>書き出し・バックアップ</strong><small>CSV / PDFはあなたがダウンロード</small></div>
        </div>
        <p className="privacy-flow-note">
          この標準フローでは、書類データを外部へ送信しません。下記の任意機能を有効にした場合のみ、対象データを送信します。
        </p>
      </section>

      <section className="privacy-transparency privacy-data-flows">
        <span className="privacy-kicker"><CloudUpload size={14} /> 任意の外部連携</span>
        <h3>送信先とデータを、機能ごとに明示</h3>
        <p>
          各機能の初期値は次のとおりです。利用者が設定・操作した場合、または配信設定で
          明示的に有効化した場合に限り、記載した範囲のデータを送信します。
        </p>
        <ul className="privacy-data-list">
          <li className="privacy-data-item">
            <span className="privacy-data-icon"><Sparkles size={16} /></span>
            <span className="privacy-data-copy">
              <strong>AI高精度抽出</strong>
              <small>対象画像と抽出指示を、利用者が設定したOpenAI互換APIへ送信します。APIキーと設定は端末内に保存されます。</small>
            </span>
            <span className="privacy-data-status">初期値: オフ</span>
          </li>
          <li className="privacy-data-item">
            <span className="privacy-data-icon"><Sparkles size={16} /></span>
            <span className="privacy-data-copy">
              <strong>AI月次レポート</strong>
              <small>対象月、取引件数、収入・支出、未収件数を含む集計テキストと生成指示を、設定済みのOpenAI互換APIへ送信します。</small>
            </span>
            <span className="privacy-data-status">操作時のみ</span>
          </li>
          <li className="privacy-data-item">
            <span className="privacy-data-icon"><Share2 size={16} /></span>
            <span className="privacy-data-copy">
              <strong>社内ファイル共有</strong>
              <small>選択したファイルと、会社・部署・ファイル名・種類・サイズ・監査用の端末識別子を、共有API経由でSupabaseの組織ストレージへ送信します。</small>
            </span>
            <span className="privacy-data-status">操作時のみ</span>
          </li>
          <li className="privacy-data-item">
            <span className="privacy-data-icon"><RefreshCw size={16} /></span>
            <span className="privacy-data-copy">
              <strong>WebDAV同期</strong>
              <small>暗号化済みのバックアップだけを、利用者が設定したWebDAVへ送信します。復号パスワードは送信データに含めず、ログイン情報は接続先の認証にのみ使用します。</small>
            </span>
            <span className="privacy-data-status">初期値: 未設定</span>
          </li>
          <li className="privacy-data-item">
            <span className="privacy-data-icon"><Server size={16} /></span>
            <span className="privacy-data-copy">
              <strong>セルフホストAPI同期</strong>
              <small>台帳などの業務データを、利用者が指定したAPIへ送信します。同期データに原票画像のBase64は含めません。</small>
            </span>
            <span className="privacy-data-status">初期値: 未設定</span>
          </li>
          <li className="privacy-data-item">
            <span className="privacy-data-icon"><ShieldCheck size={16} /></span>
            <span className="privacy-data-copy">
              <strong>匿名の改善メタデータ</strong>
              <small>版式の種類・修正フィールド名など最小限の情報のみ。書類本文・画像・抽出テキストは含めません。</small>
            </span>
            <span className="privacy-data-status">初期値: オフ</span>
          </li>
          <li className="privacy-data-item">
            <span className="privacy-data-icon"><MonitorCheck size={16} /></span>
            <span className="privacy-data-copy">
              <strong>匿名の利用統計</strong>
              <small>配信設定で有効化した場合のみ、端末IDと画面操作などのイベント情報を設定された統計APIへ送信します。書類本文・画像・抽出テキストは含めません。</small>
            </span>
            <span className="privacy-data-status">配信設定に依存</span>
          </li>
        </ul>
      </section>

      <section className="privacy-transparency">
        <h3>通信の透明性</h3>
        <p>標準機能を含め、業種AIが行う主なネットワーク通信は次のとおりです。</p>
        <ul>
          <li><ShieldCheck size={14} /> OCRエンジンと言語データの読み込み（このサイト自身の配信サーバーから）</li>
          <li><ShieldCheck size={14} /> ライセンスキーの有効性確認（/api/license）</li>
          <li><ShieldCheck size={14} /> 支払いページ（Creemのホスト型チェックアウト。カード情報はCreemが直接処理）</li>
          <li><ShieldCheck size={14} /> AI高精度抽出・AI月次レポート（設定して対象データを処理した場合のみ）</li>
          <li><ShieldCheck size={14} /> 社内ファイル共有（共有を選んだファイルのみ）</li>
          <li><ShieldCheck size={14} /> WebDAV同期・セルフホストAPI同期（設定して同期した場合のみ）</li>
          <li><ShieldCheck size={14} /> 任意の改善メタデータ（設定をオンにした場合のみ）</li>
          <li><ShieldCheck size={14} /> 匿名の利用統計（配信設定で有効化した場合のみ）</li>
        </ul>
        <p className="privacy-transparency-note">
          標準の変換・OCRでは、書類の内容・画像・抽出テキストを業種AIのサーバーへ送信しません。
          任意機能を利用した場合は、その機能の対象データだけを、機能内に表示した送信先へ送ります。
        </p>
      </section>

      <section className="privacy-quality">
        <h3>品質の透明性</h3>
        <p>
          私たちは、OCR精度も隠しません。実測データに基づく精度レポートを公開し、
          改善の過程を共有していきます。レポートは実運用データが揃い次第、ここに掲載します。
        </p>
        <div className="privacy-quality-placeholder">
          <span><FileDown size={14} /> 精度レポート</span>
          <small>実測データの準備ができ次第、公開します</small>
        </div>
      </section>

      <section className="privacy-commitment">
        <h3>私たちの約束</h3>
        <p>
          1. 標準の変換・OCRは端末内で処理します。<br />
          2. 任意の外部連携は、送信先と対象データを明示し、利用者の操作時のみ実行します。<br />
          3. 業種AIは、利用者の書類データを自社の学習・分析に使用しません。<br />
          4. 精度を公開し、誠実に改善を続けます。
        </p>
        <span className="privacy-updated">最終更新: {updated}　{`${t("appName")}`}運営</span>
      </section>
    </div>
  );
}

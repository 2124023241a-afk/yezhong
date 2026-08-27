import { FileDown, Lock, MonitorCheck, RefreshCw, ShieldCheck } from "lucide-react";
import { useAppLocale } from "./useAppLocale";

// ブランドの中核ページ。業種AIのプライバシー・品質の約束を明文化する。
export default function PrivacyPage() {
  const { t } = useAppLocale();
  const updated = "2026年8月24日";

  return (
    <div className="privacy-page">
      <section className="privacy-hero">
        <span className="privacy-kicker"><ShieldCheck size={15} /> プライバシー宣言</span>
        <h2>私たちは、あなたの書類を<br />一度もサーバーに送信しません。</h2>
        <p>
          業種AIの変換・OCR・保存はすべてブラウザ内で完結します。請求書、領収書、経理データは
          あなたの端末から出ません。
        </p>
      </section>

      <section className="privacy-grid">
        <div className="privacy-card">
          <span className="privacy-card-icon"><MonitorCheck size={18} /></span>
          <h3>端末内で完結する仕組み</h3>
          <p>
            アップロードは存在しません。ファイルはブラウザのメモリ上で直接処理され、
            処理結果は端末内（IndexedDB / ローカルストレージ）に保存されます。
            ページを閉じても、あなたの書類がどこかに転送されることはありません。
          </p>
        </div>
        <div className="privacy-card">
          <span className="privacy-card-icon"><Lock size={18} /></span>
          <h3>暗号化バックアップ</h3>
          <p>
            端末を変える場合は、AES-256-GCM + PBKDF2（10万回ストレッチ）で暗号化した
            バックアップを書き出して、新しい端末に復元できます。バックアップファイルの
            内容は、あなたのパスワードなしでは誰にも読めません。
          </p>
        </div>
        <div className="privacy-card">
          <span className="privacy-card-icon"><RefreshCw size={18} /></span>
          <h3>学習に使われない</h3>
          <p>
            あなたの書類データはモデル学習・分析に使用されません。「越用越准」の版式学習も
            すべて端末内で完結し、他のユーザーと共有されることはありません。
          </p>
        </div>
      </section>

      <section className="privacy-flow">
        <h3>データの行方</h3>
        <div className="privacy-flow-steps">
          <div><span className="privacy-flow-step">1</span><strong>書類を選ぶ</strong><small>PDF / 画像をブラウザに読み込む</small></div>
          <div><span className="privacy-flow-step">2</span><strong>端末内でOCR</strong><small>読み取りエンジンもこの端末で実行</small></div>
          <div><span className="privacy-flow-step">3</span><strong>端末内に保存</strong><small>IndexedDBに保存（クラウドなし）</small></div>
          <div><span className="privacy-flow-step">4</span><strong>書き出し・バックアップ</strong><small>CSV / PDFはあなたがダウンロード</small></div>
        </div>
        <p className="privacy-flow-note">
          すべての矢印は端末の中だけで完結します。外部サーバーへの矢印は存在しません。
        </p>
      </section>

      <section className="privacy-transparency">
        <h3>通信の透明性</h3>
        <p>業種AIが行うネットワーク通信は、次のものだけです。</p>
        <ul>
          <li><ShieldCheck size={13} /> OCRエンジンと言語データの読み込み（このサイト自身の配信サーバーから）</li>
          <li><ShieldCheck size={13} /> ライセンスキーの有効性確認（/api/license）</li>
          <li><ShieldCheck size={13} /> 支払いページ（Creemのホスト型チェックアウト。カード情報はCreemが直接処理）</li>
          <li><ShieldCheck size={13} /> 任意の改善メタデータ（設定をオンにした場合のみ。版式特徴と修正フィールド名のみで、書類内容は含まれません）</li>
        </ul>
        <p className="privacy-transparency-note">
          書類の内容・画像・変換結果・抽出テキストがサーバーに送信されることは、
          どの設定でもありません。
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
          1. あなたの書類をサーバーに送信しません。<br />
          2. あなたのデータを学習に使いません。<br />
          3. 端末を変えても、あなたのデータはあなたのものです。<br />
          4. 精度を公開し、誠実に改善を続けます。
        </p>
        <span className="privacy-updated">最終更新: {updated}　{`${t("appName")}`}運営</span>
      </section>
    </div>
  );
}
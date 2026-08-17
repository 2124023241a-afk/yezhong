import { useState } from "react";
import { Crown, FolderArchive } from "lucide-react";
import { useToast } from "../components/useToast";
import { useBilling } from "../components/BillingContext";
import FileDropZone from "../components/FileDropZone";
import { pdfEncrypt, pdfDecrypt, downloadBlob, downloadZip } from "../utils/converters";
import { useProConsumption } from "../components/useProConsumption";
import { trackEvent } from "../lib/analytics";

type Mode = "encrypt" | "decrypt";

interface PdfResult {
  name: string;
  data: Uint8Array;
}

export default function PdfEncryptDecrypt() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const consumePro = useProConsumption();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<PdfResult[]>([]);
  const [mode, setMode] = useState<Mode>("encrypt");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const handle = async () => {
    if (!files.length) { toast("error", "PDFファイルを選択してください"); return; }
    if (!password) { toast("error", mode === "encrypt" ? "パスワードを設定してください" : "PDFのパスワードを入力してください"); return; }
    if (mode === "encrypt" && password !== confirm) { toast("error", "パスワードが一致しません"); return; }
    setBusy(true);
    const done: PdfResult[] = [];
    let failed = 0;
    let firstError = "";
    try {
      for (let i = 0; i < files.length; i++) {
        try {
          const data = mode === "encrypt"
            ? await pdfEncrypt(files[i], password)
            : await pdfDecrypt(files[i], password);
          done.push({
            name: files[i].name.replace(/\.pdf$/i, "") + (mode === "encrypt" ? "_encrypted.pdf" : "_decrypted.pdf"),
            data,
          });
        } catch (e: any) {
          failed++;
          if (!firstError) firstError = e.message;
        }
      }
      setResults(done);
      if (done.length) {
        consumePro();
        trackEvent("conversion_success", { tool: "pdfencrypt", count: done.length });
      } else {
        trackEvent("conversion_error", { tool: "pdfencrypt" });
      }
      if (failed) toast("error", `${failed} 個のファイルで失敗しました。${firstError}`);
      else if (done.length) toast("success", mode === "encrypt" ? "PDFを暗号化しました" : "PDFの暗号化を解除しました");
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "pdfencrypt" });
      toast("error", e.message || "処理に失敗しました");
    }
    setBusy(false);
  };

  const downloadOne = (r: PdfResult) => {
    downloadBlob(r.data, r.name, "application/pdf");
  };

  const downloadAll = async () => {
    if (!results.length) return;
    if (!hasZip) {
      openUpgrade();
      return;
    }
    setBusy(true);
    try {
      await downloadZip(results.map((r) => ({ data: r.data, name: r.name })), mode === "encrypt" ? "encrypted-pdfs.zip" : "decrypted-pdfs.zip");
      toast("success", "ZIPのダウンロードを開始しました");
    } catch (e: any) {
      toast("error", e.message || "ZIPのダウンロードに失敗しました");
    }
    setBusy(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF暗号化・解除</h2>
      <p>PDFにパスワードを設定、または既存のパスワードを解除します。複数PDFの一括処理とZIPダウンロードに対応。</p>
      <div className="mode-switch">
        <button className={mode === "encrypt" ? "active" : ""} onClick={() => { setMode("encrypt"); setConfirm(""); setResults([]); }}>暗号化</button>
        <button className={mode === "decrypt" ? "active" : ""} onClick={() => { setMode("decrypt"); setResults([]); }}>解除</button>
      </div>
      <FileDropZone
        accept=".pdf"
        multiple
        onFiles={(fs) => { setFiles(fs); setResults([]); }}
        label="PDFをここにドロップ"
        hint={mode === "encrypt" ? "複数PDFを一括でパスワード保護" : "複数PDFを一括で解除"}
      />
      {files.length > 0 && (
        <div className="tool-controls">
          <p className="selected-file">{files.length} ファイルを選択（同じパスワードで処理）</p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "encrypt" ? "new-password" : "current-password"}
            placeholder={mode === "encrypt" ? "パスワードを設定" : "パスワードを入力"}
          />
          {mode === "encrypt" && (
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              placeholder="パスワードを再入力"
            />
          )}
          <button onClick={handle} disabled={busy}>{busy ? "処理中..." : mode === "encrypt" ? "PDFを暗号化" : "PDFの暗号化を解除"}</button>
        </div>
      )}
      {results.length > 0 && (
        <>
          <div className="file-list">
            {results.map((r) => (
              <span key={r.name}>
                <span className="batch-file-name" title={r.name}>{r.name}</span>
                <button onClick={() => downloadOne(r)}>ダウンロード</button>
              </span>
            ))}
          </div>
          <div className="result-actions">
            {hasZip ? (
              <button onClick={downloadAll} disabled={busy}>
                <FolderArchive size={14} /> すべてZIPでダウンロード（{results.length}）
              </button>
            ) : (
              <button className="btn-secondary" onClick={openUpgrade}>
                <Crown size={14} /> ZIP一括ダウンロードはPro
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

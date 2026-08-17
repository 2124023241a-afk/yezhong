import { useState } from "react";
import { Crown, FolderArchive } from "lucide-react";
import { useToast } from "../components/useToast";
import { useBilling } from "../components/BillingContext";
import FileDropZone from "../components/FileDropZone";
import { pdfWatermark, downloadBlob, downloadZip } from "../utils/converters";
import { useProConsumption } from "../components/useProConsumption";
import { trackEvent } from "../lib/analytics";

interface WatermarkResult {
  name: string;
  data: Uint8Array;
}

export default function PdfWatermark() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const consumePro = useProConsumption();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<WatermarkResult[]>([]);
  const [t, setT] = useState("社外秘");
  const [o, setO] = useState(0.15);
  const [p, setP] = useState(false);

  const h = async () => {
    if (!files.length || !t) {
      toast("error", "ファイルを選択し、透かし文字を入力してください");
      return;
    }
    setP(true);
    const done: WatermarkResult[] = [];
    let failed = 0;
    let firstError = "";
    try {
      for (let i = 0; i < files.length; i++) {
        try {
          const data = await pdfWatermark(files[i], t, o);
          done.push({ name: files[i].name.replace(/\.pdf$/i, "_wm.pdf"), data });
        } catch (e: any) {
          failed++;
          if (!firstError) firstError = e.message;
        }
      }
      setResults(done);
      if (done.length) {
        consumePro();
        trackEvent("conversion_success", { tool: "watermark", count: done.length });
      } else {
        trackEvent("conversion_error", { tool: "watermark" });
      }
      if (failed) toast("error", `${failed} 個のファイルで失敗しました。${firstError}`);
      else if (done.length) toast("success", `${done.length} 件のPDFに透かしを追加しました`);
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "watermark" });
      toast("error", e.message);
    }
    setP(false);
  };

  const downloadOne = (result: WatermarkResult) => {
    downloadBlob(result.data, result.name, "application/pdf");
  };

  const downloadAll = async () => {
    if (!results.length) return;
    if (!hasZip) {
      openUpgrade();
      return;
    }
    setP(true);
    try {
      await downloadZip(results.map((r) => ({ data: r.data, name: r.name })), "watermarked-pdfs.zip");
      toast("success", "ZIPのダウンロードを開始しました");
    } catch (e: any) {
      toast("error", e.message || "ZIPのダウンロードに失敗しました");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF透かし</h2>
      <p>全ページに斜めの透かしを追加します。複数PDFの一括処理とZIPダウンロードに対応。</p>
      <FileDropZone accept=".pdf" multiple onFiles={(fs) => { setFiles(fs); setResults([]); }} label="PDFをここにドロップ" hint="複数PDFを一括処理" />
      {files.length > 0 && (
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>{files.length} ファイルを選択</p>
          <input type="text" value={t} onChange={(e) => setT(e.target.value)} placeholder="透かし文字" />
          <div className="convert-controls">
            <span>不透明度: {Math.round(o * 100)}%</span>
            <input type="range" min="0.05" max="0.5" step="0.05" value={o} onChange={(e) => setO(+e.target.value)} />
          </div>
          <button onClick={h} disabled={p}>{p ? "追加中..." : "透かしを追加"}</button>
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
              <button onClick={downloadAll} disabled={p}>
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

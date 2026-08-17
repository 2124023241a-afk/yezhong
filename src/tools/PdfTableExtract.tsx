import { useState } from "react";
import { Crown, FolderArchive } from "lucide-react";
import { useToast } from "../components/useToast";
import { useBilling } from "../components/BillingContext";
import FileDropZone from "../components/FileDropZone";
import { pdfExtractTables, downloadBlob, downloadZip } from "../utils/converters";
import { useProConsumption } from "../components/useProConsumption";
import { trackEvent } from "../lib/analytics";

interface TableResult {
  name: string;
  data: Uint8Array;
}

export default function PdfTableExtract() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const consumePro = useProConsumption();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [results, setResults] = useState<TableResult[]>([]);
  const [p, setP] = useState(false);

  const h = async (fs: File[]) => {
    setP(true);
    setResults([]);
    const done: TableResult[] = [];
    let failed = 0;
    let firstError = "";
    try {
      for (let i = 0; i < fs.length; i++) {
        try {
          const data = await pdfExtractTables(fs[i]);
          done.push({ name: fs[i].name.replace(/\.pdf$/i, "_tables.xlsx"), data });
        } catch (e: any) {
          failed++;
          if (!firstError) firstError = e.message;
        }
      }
      setResults(done);
      if (done.length) {
        consumePro();
        trackEvent("conversion_success", { tool: "tableextract", count: done.length });
      } else {
        trackEvent("conversion_error", { tool: "tableextract" });
      }
      if (failed) toast("error", `${failed} 個のファイルで失敗しました。${firstError}`);
      else if (done.length) toast("success", `${done.length} 件の表を抽出しました`);
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "tableextract" });
      toast("error", e.message);
    }
    setP(false);
  };

  const downloadOne = (r: TableResult) => {
    downloadBlob(r.data, r.name, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  };

  const downloadAll = async () => {
    if (!results.length) return;
    if (!hasZip) {
      openUpgrade();
      return;
    }
    setP(true);
    try {
      await downloadZip(results.map((r) => ({ data: r.data, name: r.name })), "extracted-tables.zip");
      toast("success", "ZIPのダウンロードを開始しました");
    } catch (e: any) {
      toast("error", e.message || "ZIPのダウンロードに失敗しました");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF表抽出</h2>
      <p>PDF内の表を検出してExcelに抽出します。複数PDFの一括処理とZIPダウンロードに対応。</p>
      <FileDropZone accept=".pdf" multiple onFiles={h} label="表を含むPDFをここにドロップ" hint="複数PDFを一括抽出" />
      {p && <div className="status"><div className="spinner" />表を解析中...</div>}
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

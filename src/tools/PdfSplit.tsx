import { useState } from "react";
import { Crown } from "lucide-react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { useBilling } from "../components/BillingContext";
import { splitPdf, downloadBlob, downloadZip } from "../utils/converters";
import { trackEvent } from "../lib/analytics";

export default function PdfSplit() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [pages, setPages] = useState<Uint8Array[]>([]);
  const [p, setP] = useState(false);

  const h = async (fs: File[]) => {
    setP(true);
    try {
      setPages(await splitPdf(fs[0]));
      trackEvent("conversion_success", { tool: "split" });
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "split" });
      toast("error", e.message);
    }
    setP(false);
  };

  const downloadOne = (data: Uint8Array, i: number) => {
    downloadBlob(data, "page_" + (i + 1) + ".pdf", "application/pdf");
  };

  const downloadAll = async () => {
    if (!hasZip) {
      openUpgrade();
      return;
    }
    setP(true);
    try {
      await downloadZip(
        pages.map((data, i) => ({ data, name: "page_" + (i + 1) + ".pdf" })),
        "split.zip"
      );
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDFを分割</h2>
      <p>各ページを個別のPDFとして書き出します。1ページずつ、またはZIPで一括ダウンロードできます。</p>
      <FileDropZone accept=".pdf" onFiles={h} label="PDFをここにドロップ" hint="1つのPDFを複数のページファイルに" />
      {p && <div className="status"><div className="spinner" />ページを分割中...</div>}
      {pages.length > 0 && (
        <>
          <div className="file-list">
            {pages.map((data, i) => (
              <span key={i}>
                {i + 1}ページ
                <button onClick={() => downloadOne(data, i)}>ダウンロード</button>
              </span>
            ))}
          </div>
          <div className="result-actions">
            {hasZip ? (
              <button onClick={downloadAll} disabled={p}>すべてZIPでダウンロード（{pages.length}ページ）</button>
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

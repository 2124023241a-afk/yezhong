import { useState } from "react";
import { Crown } from "lucide-react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { useBilling } from "../components/BillingContext";
import { splitPdf, downloadBlob, downloadZip } from "../utils/converters";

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
    } catch (e: any) {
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
      <h2>Split PDF</h2>
      <p>Extract every page as an individual PDF file. Download pages one by one or as a ZIP archive.</p>
      <FileDropZone accept=".pdf" onFiles={h} label="Drop PDF here" hint="Single PDF to multiple page files" />
      {p && <div className="status"><div className="spinner" />Splitting pages...</div>}
      {pages.length > 0 && (
        <>
          <div className="file-list">
            {pages.map((data, i) => (
              <span key={i}>
                Page {i + 1}
                <button onClick={() => downloadOne(data, i)}>Download</button>
              </span>
            ))}
          </div>
          <div className="result-actions">
            {hasZip ? (
              <button onClick={downloadAll} disabled={p}>Download all as ZIP ({pages.length} pages)</button>
            ) : (
              <button className="btn-secondary" onClick={openUpgrade}>
                <Crown size={14} /> ZIP batch download is Pro
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

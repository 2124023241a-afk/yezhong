import { useState } from "react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { imagesToPdf, downloadBlob } from "../utils/converters";
import { trackEvent } from "../lib/analytics";

export default function ImageToPdf() {
  const { toast } = useToast();
  const [p, setP] = useState(false);

  const h = async (fs: File[]) => {
    setP(true);
    try {
      downloadBlob(await imagesToPdf(fs), "images.pdf", "application/pdf");
      trackEvent("conversion_success", { tool: "img2pdf" });
    } catch (e) {
      trackEvent("conversion_error", { tool: "img2pdf" });
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>画像をPDFに変換</h2>
      <p>複数の画像を1つのPDF文書にまとめます。</p>
      <FileDropZone accept=".png,.jpg,.jpeg,.webp,.bmp" multiple onFiles={h} label="画像をここにドロップ" hint="複数の画像に対応" />
      {p && <div className="status"><div className="spinner" />PDFを作成中...</div>}
    </div>
  );
}

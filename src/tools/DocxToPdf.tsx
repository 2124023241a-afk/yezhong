import { useState } from "react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { docxToPdf } from "../utils/converters";
import { trackEvent } from "../lib/analytics";

export default function DocxToPdf() {
  const { toast } = useToast();
  const [p, setP] = useState(false);
  const [f, setF] = useState("");

  const h = async (fs: File[]) => {
    setF(fs[0].name);
    setP(true);
    try {
      await docxToPdf(fs[0]);
      trackEvent("conversion_success", { tool: "docx2pdf" });
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "docx2pdf" });
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>WordをPDFに変換</h2>
      <p>Word（.docx）を書式を保ったままPDFに変換します。表、画像、多言語に対応。</p>
      <FileDropZone accept=".docx" onFiles={h} label={f || "Word文書をここにドロップ"} hint=".docx ファイルに対応" />
      {p && <div className="status"><div className="spinner" />{f} を変換中...</div>}
    </div>
  );
}

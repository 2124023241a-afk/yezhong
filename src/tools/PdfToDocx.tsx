import { useState } from "react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { pdfToDocx, downloadBlob } from "../utils/converters";
import { trackEvent } from "../lib/analytics";

export default function PdfToDocx() {
  const { toast } = useToast();
  const [p, setP] = useState(false);
  const [f, setF] = useState("");

  const h = async (fs: File[]) => {
    setF(fs[0].name);
    setP(true);
    try {
      downloadBlob(
        await pdfToDocx(fs[0]),
        fs[0].name.replace(/\.pdf$/i, ".docx"),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      trackEvent("conversion_success", { tool: "pdf2docx" });
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "pdf2docx" });
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDFをWordに変換</h2>
      <p>PDFのテキストを編集可能なWord文書に抽出します。</p>
      <FileDropZone accept=".pdf" onFiles={h} label="PDFをここにドロップ" hint="テキストを .docx へ" />
      {p && <div className="status"><div className="spinner" />{f} を変換中...</div>}
    </div>
  );
}

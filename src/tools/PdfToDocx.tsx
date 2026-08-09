import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { pdfToDocx, downloadBlob } from "../utils/converters";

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
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF to Word</h2>
      <p>Extract text from PDF into editable Word documents.</p>
      <FileDropZone accept=".pdf" onFiles={h} label="Drop PDF here" hint="Text to .docx" />
      {p && <div className="status"><div className="spinner" />Converting {f}...</div>}
    </div>
  );
}

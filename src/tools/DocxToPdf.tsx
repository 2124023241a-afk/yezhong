import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { docxToPdf } from "../utils/converters";

export default function DocxToPdf() {
  const { toast } = useToast();
  const [p, setP] = useState(false);
  const [f, setF] = useState("");

  const h = async (fs: File[]) => {
    setF(fs[0].name);
    setP(true);
    try {
      await docxToPdf(fs[0]);
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>Word to PDF</h2>
      <p>Convert .docx documents to PDF preserving formatting. Supports tables, images, and all languages.</p>
      <FileDropZone accept=".docx" onFiles={h} label={f || "Drop Word document here"} hint="Supports .docx files" />
      {p && <div className="status"><div className="spinner" />Converting {f}...</div>}
    </div>
  );
}

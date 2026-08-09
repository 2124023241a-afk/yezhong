import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { pdfExtractTables, downloadBlob } from "../utils/converters";

export default function PdfTableExtract() {
  const { toast } = useToast();
  const [p, setP] = useState(false);

  const h = async (fs: File[]) => {
    setP(true);
    try {
      downloadBlob(
        await pdfExtractTables(fs[0]),
        fs[0].name.replace(/\.pdf$/i, "_tables.xlsx"),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF Table Extraction</h2>
      <p>Detect and extract tables from PDFs into Excel.</p>
      <FileDropZone accept=".pdf" onFiles={h} label="Drop PDF with tables here" hint="Tables to Excel" />
      {p && <div className="status"><div className="spinner" />Analyzing tables...</div>}
    </div>
  );
}

import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { imagesToPdf, downloadBlob } from "../utils/converters";

export default function ImageToPdf() {
  const { toast } = useToast();
  const [p, setP] = useState(false);

  const h = async (fs: File[]) => {
    setP(true);
    try {
      downloadBlob(await imagesToPdf(fs), "images.pdf", "application/pdf");
    } catch (e) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>Images to PDF</h2>
      <p>Combine multiple images into a single PDF document.</p>
      <FileDropZone accept=".png,.jpg,.jpeg,.webp,.bmp" multiple onFiles={h} label="Drop images here" hint="Multiple images supported" />
      {p && <div className="status"><div className="spinner" />Creating PDF...</div>}
    </div>
  );
}

import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { pdfWatermark, downloadBlob } from "../utils/converters";

export default function PdfWatermark() {
  const { toast } = useToast();
  const [f, setF] = useState<File | null>(null);
  const [t, setT] = useState("CONFIDENTIAL");
  const [o, setO] = useState(0.15);
  const [p, setP] = useState(false);

  const h = async () => {
    if (!f || !t) {
      toast("error", "Select a file and enter watermark text");
      return;
    }
    setP(true);
    try {
      downloadBlob(await pdfWatermark(f, t, o), f.name.replace(".pdf", "_wm.pdf"), "application/pdf");
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF Watermark</h2>
      <p>Add diagonal watermarks to every page. Supports all languages.</p>
      <FileDropZone accept=".pdf" onFiles={(fs) => setF(fs[0])} label="Drop PDF here" hint="Add text watermark" />
      {f && (
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <input type="text" value={t} onChange={(e) => setT(e.target.value)} placeholder="Watermark text" />
          <div className="convert-controls">
            <span>Opacity: {Math.round(o * 100)}%</span>
            <input type="range" min="0.05" max="0.5" step="0.05" value={o} onChange={(e) => setO(+e.target.value)} />
          </div>
          <button onClick={h} disabled={p}>{p ? "Adding..." : "Add Watermark"}</button>
        </div>
      )}
    </div>
  );
}

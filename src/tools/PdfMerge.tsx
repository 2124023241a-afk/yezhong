import { useState, useRef } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { mergePdfs, downloadBlob } from "../utils/converters";

export default function PdfMerge() {
  const { toast } = useToast();
  const [fs, setFs] = useState<File[]>([]);
  const [p, setP] = useState(false);
  const dragIdx = useRef(-1);

  const h = async () => {
    if (fs.length < 2) return;
    setP(true);
    try {
      downloadBlob(await mergePdfs(fs), "merged.pdf", "application/pdf");
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  const move = (from: number, to: number) => {
    const arr = [...fs];
    const [item] = arr.splice(from, 1);
    arr.splice(to, 0, item);
    setFs(arr);
  };

  return (
    <div className="tool-page">
      <h2>Merge PDFs</h2>
      <p>Combine multiple PDFs. Drag to reorder before merging.</p>
      <FileDropZone accept=".pdf" multiple onFiles={(nfs) => setFs((prev) => [...prev, ...nfs])} label="Drop PDF files here" hint="Multiple PDFs supported" />
      {fs.length > 0 && (
        <div className="file-list">
          {fs.map((f, i) => (
            <span
              key={i + f.name}
              draggable
              onDragStart={() => (dragIdx.current = i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => { const to = i; move(dragIdx.current, to); }}
              style={{ cursor: "grab" }}
            >
              {f.name}
              <button onClick={() => setFs(fs.filter((_, j) => j !== i))}>x</button>
            </span>
          ))}
        </div>
      )}
      {fs.length > 1 && <button onClick={h} disabled={p}>{p ? "Merging..." : "Merge PDFs"}</button>}
    </div>
  );
}

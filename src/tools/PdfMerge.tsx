import { useState, useRef } from "react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { mergePdfs, downloadBlob } from "../utils/converters";
import { trackEvent } from "../lib/analytics";

export default function PdfMerge() {
  const { toast } = useToast();
  const [fs, setFs] = useState<File[]>([]);
  const [p, setP] = useState(false);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const dragIdx = useRef(-1);

  const h = async () => {
    if (fs.length < 2) return;
    setP(true);
    try {
      downloadBlob(await mergePdfs(fs), "merged.pdf", "application/pdf");
      trackEvent("conversion_success", { tool: "merge" });
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "merge" });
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
      <h2>PDFを結合</h2>
      <p>複数のPDFを結合します。結合前に行をドラッグして順番を変更できます。</p>
      <FileDropZone accept=".pdf" multiple onFiles={(nfs) => setFs((prev) => [...prev, ...nfs])} label="PDFファイルをここにドロップ" hint="複数のPDFに対応" />
      {fs.length > 0 && (
        <div className="file-list">
          {fs.map((f, i) => (
            <span
              key={i + f.name}
              draggable
              onDragStart={() => (dragIdx.current = i)}
              onDragOver={(e) => { e.preventDefault(); setDragOverIdx(i); }}
              onDragLeave={() => setDragOverIdx((cur) => (cur === i ? null : cur))}
              onDrop={() => { const to = i; move(dragIdx.current, to); setDragOverIdx(null); }}
              className={dragOverIdx === i ? "drag-over" : ""}
              style={{ cursor: "grab" }}
            >
              {f.name}
              <button type="button" title="削除" aria-label="削除" onClick={() => setFs(fs.filter((_, j) => j !== i))}>×</button>
            </span>
          ))}
        </div>
      )}
      {fs.length > 1 && <button onClick={h} disabled={p}>{p ? "結合中..." : "PDFを結合"}</button>}
    </div>
  );
}

import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { docDiff } from "../utils/converters";

export default function DocDiff() {
  const { toast } = useToast();
  const [fs, setFs] = useState<File[]>([]);
  const [r, setR] = useState("");
  const [proc, setP] = useState(false);

  const h = async (nfs: File[]) => {
    const next = fs.length < 2 ? [...fs, ...nfs].slice(0, 2) : nfs.slice(0, 2);
    setFs(next);
    if (next.length === 2) {
      setP(true);
      try {
        const { diffHtml } = await docDiff(next);
        setR(diffHtml);
      } catch (e: any) {
        toast("error", e.message);
      }
      setP(false);
    }
  };

  return (
    <div className="tool-page">
      <h2>Document Diff</h2>
      <p>Compare two documents. Green = added, Red = removed.</p>
      <FileDropZone accept=".pdf,.docx,.txt" onFiles={h} label={"Drop document " + (fs.length + 1) + " here"} hint="PDF, DOCX, TXT" />
      {fs.length > 0 && (
        <div className="file-list">
          {fs.map((f, i) => (
            <span key={i}>
              {i === 0 ? "A" : "B"}: {f.name}
              <button onClick={() => { setFs(fs.filter((_, j) => j !== i)); setR(""); }}>x</button>
            </span>
          ))}
        </div>
      )}
      {proc && <div className="status"><div className="spinner" />Comparing...</div>}
      {r && (
        <div className="result-actions">
          <div className="preview-box" style={{ maxHeight: 500 }} dangerouslySetInnerHTML={{ __html: r }} />
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { docDiff } from "../utils/converters";
import { useProConsumption } from "../components/useProConsumption";
import { trackEvent } from "../lib/analytics";

export default function DocDiff() {
  const { toast } = useToast();
  const consumePro = useProConsumption();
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
        if (!consumePro()) return;
        setR(diffHtml);
        trackEvent("conversion_success", { tool: "diff" });
      } catch (e: any) {
        trackEvent("conversion_error", { tool: "diff" });
        toast("error", e.message);
      }
      setP(false);
    }
  };

  return (
    <div className="tool-page">
      <h2>文書差分</h2>
      <p>2つの文書を比較します。緑=追加、赤=削除。</p>
      <FileDropZone accept=".pdf,.docx,.txt" onFiles={h} label={"文書 " + (fs.length + 1) + " をここにドロップ"} hint="PDF, DOCX, TXT" />
      {fs.length > 0 && (
        <div className="file-list">
          {fs.map((f, i) => (
            <span key={i}>
              {i === 0 ? "A" : "B"}: {f.name}
              <button
                type="button"
                title="削除"
                aria-label="削除"
                onClick={() => { setFs(fs.filter((_, j) => j !== i)); setR(""); }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {proc && <div className="status"><div className="spinner" />比較中...</div>}
      {r && (
        <div className="result-actions">
          <div className="preview-box" style={{ maxHeight: 500 }} dangerouslySetInnerHTML={{ __html: r }} />
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import FileDropZone from "../components/FileDropZone";
import { useToast } from "../components/Toast";
import { downloadText, docxToHtml, docxToText, sanitizeHtml } from "../utils/converters";

export default function DocxToHtml() {
  const { toast } = useToast();
  const [p, setP] = useState(false);
  const [r, setR] = useState<{ html: string; text: string } | null>(null);

  const h = async (fs: File[]) => {
    setP(true);
    try {
      const [html, text] = await Promise.all([docxToHtml(fs[0]), docxToText(fs[0])]);
      setR({ html, text });
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>Word to HTML / TXT</h2>
      <p>Extract HTML or plain text from Word documents. Useful for web publishing or content migration.</p>
      <FileDropZone accept=".docx" onFiles={h} label="Drop Word document here" hint="Supports .docx" />
      {p && <div className="status"><div className="spinner" />Processing...</div>}
      {r && (
        <div className="result-actions">
          <button onClick={() => downloadText(r.html, "output.html")}>Download HTML</button>
          <button onClick={() => downloadText(r.text, "output.txt")}>Download TXT</button>
          <details>
            <summary>Preview HTML</summary>
            <div className="preview-box" dangerouslySetInnerHTML={{ __html: sanitizeHtml(r.html).slice(0, 5000) }} />
          </details>
        </div>
      )}
    </div>
  );
}

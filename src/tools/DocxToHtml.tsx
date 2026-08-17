import { useState } from "react";
import FileDropZone from "../components/FileDropZone";
import { useToast } from "../components/useToast";
import { downloadText, docxToHtml, docxToText, sanitizeHtml } from "../utils/converters";
import { trackEvent } from "../lib/analytics";

export default function DocxToHtml() {
  const { toast } = useToast();
  const [p, setP] = useState(false);
  const [r, setR] = useState<{ html: string; text: string } | null>(null);

  const h = async (fs: File[]) => {
    setP(true);
    try {
      const [html, text] = await Promise.all([docxToHtml(fs[0]), docxToText(fs[0])]);
      setR({ html, text });
      trackEvent("conversion_success", { tool: "docx2html" });
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "docx2html" });
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>WordをHTML / TXTに</h2>
      <p>Word文書からHTMLまたはプレーンテキストを抽出します。Web公開やコンテンツ移行に便利です。</p>
      <FileDropZone accept=".docx" onFiles={h} label="Word文書をここにドロップ" hint=".docx に対応" />
      {p && <div className="status"><div className="spinner" />処理中...</div>}
      {r && (
        <div className="result-actions">
          <button onClick={() => downloadText(r.html, "output.html")}>HTMLをダウンロード</button>
          <button onClick={() => downloadText(r.text, "output.txt")}>TXTをダウンロード</button>
          <details>
            <summary>HTMLをプレビュー</summary>
            <div className="preview-box" dangerouslySetInnerHTML={{ __html: sanitizeHtml(r.html).slice(0, 5000) }} />
          </details>
        </div>
      )}
    </div>
  );
}

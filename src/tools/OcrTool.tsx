import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { ocrImage, downloadText } from "../utils/converters";

const DOWNLOAD_HINT = "First use loads the bundled OCR engine and language data (~5 MB). Keep your connection on.";

function friendlyStatus(status: string): string {
  if (status === "recognizing text") return "Recognizing text...";
  if (status === "loading language traineddata") return "Downloading language pack...";
  if (status === "loading tesseract core") return "Loading OCR engine...";
  if (status === "initializing tesseract") return "Initializing OCR...";
  return status;
}

export default function OcrTool() {
  const { toast } = useToast();
  const [r, setR] = useState("");
  const [p, setP] = useState(false);
  const [prog, setProg] = useState("");

  const h = async (fs: File[]) => {
    if (!navigator.onLine) {
      toast("error", "OCR needs to download language data. Check your connection and try again.");
      return;
    }
    setP(true);
    setR("");
    setProg("Loading OCR engine...");
    try {
      const text = await ocrImage(fs[0], (m) => {
        if (m.status === "recognizing text") setProg(`Recognizing text... ${Math.round(m.progress * 100)}%`);
        else setProg(friendlyStatus(m.status));
      });
      setR(text);
    } catch (e) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>OCR Recognition</h2>
      <p>Extract text from scanned images and screenshots. Supports Chinese and English.</p>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>{DOWNLOAD_HINT}</p>
      <FileDropZone accept=".png,.jpg,.jpeg,.webp,.bmp" onFiles={h} label="Drop image here" hint="Best results with clear text, 200+ DPI" />
      {p && <div className="status"><div className="spinner" />{prog || "Processing..."}</div>}
      {r && (
        <div className="result-actions">
          <button onClick={() => downloadText(r, "ocr_result.txt")}>Download Text</button>
          <details>
            <summary>Preview extracted text</summary>
            <div className="preview-box"><pre style={{ whiteSpace: "pre-wrap" }}>{r.slice(0, 5000)}</pre></div>
          </details>
        </div>
      )}
    </div>
  );
}

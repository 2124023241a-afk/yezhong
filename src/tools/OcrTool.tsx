import { useState } from "react";
import { Crown, FolderArchive } from "lucide-react";
import { useToast } from "../components/useToast";
import { useBilling } from "../components/BillingContext";
import FileDropZone from "../components/FileDropZone";
import { ocrImage, downloadText, downloadZip } from "../utils/converters";
import { useProConsumption } from "../components/useProConsumption";
import { joinOcrLangs, OCR_LANGUAGE_OPTIONS } from "../lib/ocr";
import { trackEvent } from "../lib/analytics";

const DOWNLOAD_HINT = "初回利用時はOCRエンジンと選択した言語データのみを読み込みます（日本語のみ約8MB）。通信環境を確認してください。";

interface OcrResult {
  name: string;
  text: string;
}

function friendlyStatus(status: string): string {
  if (status === "recognizing text") return "テキストを認識中...";
  if (status === "loading language traineddata") return "言語データを読み込み中...";
  if (status === "loading tesseract core") return "OCRエンジンを読み込み中...";
  if (status === "initializing tesseract") return "OCRを初期化中...";
  return status;
}

export default function OcrTool() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const consumePro = useProConsumption();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [results, setResults] = useState<OcrResult[]>([]);
  const [preview, setPreview] = useState("");
  const [p, setP] = useState(false);
  const [prog, setProg] = useState("");
  const [langs, setLangs] = useState<string[]>(["jpn"]);

  const toggleLang = (id: string) => {
    setLangs((prev) => {
      if (prev.includes(id)) return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      return [...prev, id];
    });
  };

  const h = async (fs: File[]) => {
    if (!navigator.onLine) {
      toast("error", "OCRの言語データを読み込めません。通信環境を確認して再度お試しください。");
      return;
    }
    setP(true);
    setResults([]);
    setPreview("");
    const done: OcrResult[] = [];
    let failed = 0;
    let firstError = "";
    try {
      for (let i = 0; i < fs.length; i++) {
        setProg(`画像を読み取り中 ${i + 1}/${fs.length}...`);
        try {
          const text = await ocrImage(fs[i], joinOcrLangs(langs), (m) => {
            if (m.status === "recognizing text") setProg(`${fs[i].name}: テキストを認識中... ${Math.round(m.progress * 100)}%`);
            else setProg(`${fs[i].name}: ${friendlyStatus(m.status)}`);
          });
          done.push({ name: fs[i].name.replace(/\.[^.]+$/, "") + ".txt", text });
        } catch (e: any) {
          failed++;
          if (!firstError) firstError = e.message;
        }
      }
      setResults(done);
      setPreview(done.map((item) => `--- ${item.name} ---\n${item.text}`).join("\n\n"));
      if (done.length) {
        consumePro();
        trackEvent("conversion_success", { tool: "ocr", count: done.length });
      } else {
        trackEvent("conversion_error", { tool: "ocr" });
      }
      if (failed) toast("error", `${failed} 個のファイルで失敗しました。${firstError}`);
      else if (done.length) toast("success", `${done.length} 枚の画像を認識しました`);
    } catch (e) {
      trackEvent("conversion_error", { tool: "ocr" });
      toast("error", e.message);
    }
    setP(false);
    setProg("");
  };

  const downloadAll = async () => {
    if (!results.length) return;
    if (!hasZip) {
      openUpgrade();
      return;
    }
    setP(true);
    try {
      await downloadZip(
        results.map((item) => ({ data: new TextEncoder().encode(item.text), name: item.name })),
        "ocr-results.zip"
      );
      toast("success", "ZIPのダウンロードを開始しました");
    } catch (e: any) {
      toast("error", e.message || "ZIPのダウンロードに失敗しました");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>OCR文字認識</h2>
      <p>スキャン画像やスクリーンショットからテキストを抽出します。複数枚の一括認識とZIPダウンロードに対応。</p>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>{DOWNLOAD_HINT}</p>
      <div className="mode-switch" role="group" aria-label="読み取り言語">
        {OCR_LANGUAGE_OPTIONS.map((opt) => (
          <button key={opt.id} type="button" className={langs.includes(opt.id) ? "active" : ""} disabled={p} onClick={() => toggleLang(opt.id)}>
            {opt.label}
          </button>
        ))}
      </div>
      <FileDropZone accept=".png,.jpg,.jpeg,.webp,.bmp" multiple onFiles={h} label="画像をここにドロップ" hint="複数枚を一括認識（200DPI以上で高精度）" />
      {p && <div className="status"><div className="spinner" />{prog || "処理中..."}</div>}
      {results.length > 0 && (
        <>
          <div className="file-list">
            {results.map((item) => (
              <span key={item.name}>
                <span className="batch-file-name" title={item.name}>{item.name}</span>
                <button onClick={() => downloadText(item.text, item.name)}>ダウンロード</button>
              </span>
            ))}
          </div>
          <div className="result-actions">
            {hasZip ? (
              <button onClick={downloadAll} disabled={p}>
                <FolderArchive size={14} /> すべてZIPでダウンロード（{results.length}）
              </button>
            ) : (
              <button className="btn-secondary" onClick={openUpgrade}>
                <Crown size={14} /> ZIP一括ダウンロードはPro
              </button>
            )}
            <details>
              <summary>抽出テキストをプレビュー</summary>
              <div className="preview-box"><pre style={{ whiteSpace: "pre-wrap" }}>{preview.slice(0, 8000)}</pre></div>
            </details>
          </div>
        </>
      )}
    </div>
  );
}

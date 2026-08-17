import { useState } from "react";
import { Crown, Download, FolderArchive } from "lucide-react";
import { useToast } from "../components/useToast";
import { useBilling } from "../components/BillingContext";
import FileDropZone from "../components/FileDropZone";
import { convertImage, downloadDataUrl, downloadZip } from "../utils/converters";
import { trackEvent } from "../lib/analytics";
import { readImageSize } from "../utils/converters";
import {
  BATCH_MEMORY_ERROR,
  IMAGE_SIZE_ERROR,
  batchMemoryOverLimit,
  imageTooLarge,
} from "../lib/imageGuard";

const F = ["png", "jpeg", "webp", "bmp"] as const;

interface ConvertedResult {
  name: string;
  dataUrl: string;
}

export default function ImageConvert() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<ConvertedResult[]>([]);
  const [fmt, setFmt] = useState<"png" | "jpeg" | "webp" | "bmp">("png");
  const [p, setP] = useState(false);
  const [progress, setProgress] = useState("");

  const h = (fs: File[]) => {
    setFiles(fs);
    setResults([]);
  };

  const convAll = async () => {
    if (!files.length) return;
    const sizes = await Promise.all(files.map((file) => readImageSize(file)));
    if (sizes.some((size) => imageTooLarge(size.width, size.height))) {
      toast("error", IMAGE_SIZE_ERROR);
      return;
    }
    if (batchMemoryOverLimit(sizes)) {
      toast("error", BATCH_MEMORY_ERROR);
      return;
    }
    setP(true);
    const done: ConvertedResult[] = [];
    let failed = 0;
    let firstError = "";
    try {
      for (let i = 0; i < files.length; i++) {
        setProgress(`変換中 ${i + 1}/${files.length}...`);
        try {
          const dataUrl = await convertImage(files[i], fmt);
          done.push({
            name: files[i].name.replace(/\.[^.]+$/, "." + fmt),
            dataUrl,
          });
        } catch (e: any) {
          failed++;
          if (!firstError) firstError = e.message || "変換に失敗しました";
        }
      }
      setResults(done);
      if (done.length) trackEvent("conversion_success", { tool: "imgconvert" });
      else if (failed) trackEvent("conversion_error", { tool: "imgconvert" });
      if (failed) {
        toast("error", `${failed} 個のファイルで失敗しました。${firstError}`);
      } else if (done.length) {
        toast("success", `${done.length} 枚の画像を変換しました`);
      }
    } finally {
      setP(false);
      setProgress("");
    }
  };

  const downloadOne = (r: ConvertedResult) => {
    downloadDataUrl(r.dataUrl, r.name);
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
        await Promise.all(results.map(async (r) => ({
          data: new Uint8Array(await (await fetch(r.dataUrl)).arrayBuffer()),
          name: r.name,
        }))),
        "converted-images.zip"
      );
      toast("success", "ZIPのダウンロードを開始しました");
    } catch (e: any) {
      toast("error", e.message || "ZIPのダウンロードに失敗しました");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>画像形式を変換</h2>
      <p>PNG、JPEG、WebP、BMP形式を1枚ずつ、または一括で変換します。</p>
      <FileDropZone accept=".png,.jpg,.jpeg,.webp,.bmp" multiple onFiles={h} label="画像をここにドロップ" hint="PNG, JPEG, WebP, BMP" />
      {files.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>{files.length} ファイルを選択</p>
          <div style={{ display: "flex", gap: 6 }}>
            {F.map((x) => (
              <button
                key={x}
                onClick={() => setFmt(x)}
                style={{ background: fmt === x ? "var(--accent)" : "var(--surface)", margin: 0 }}
              >
                {x.toUpperCase()}
              </button>
            ))}
          </div>
          <button onClick={convAll} disabled={p} style={{ marginTop: 12 }}>
            {p ? progress || "変換中..." : `すべて ${fmt.toUpperCase()} に変換`}
          </button>
        </div>
      )}
      {p && !results.length && <div className="status"><div className="spinner" />{progress || "変換中..."}</div>}
      {results.length > 0 && (
        <>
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
          </div>
          <div className="image-grid">
            {results.map((r) => (
              <figure key={r.name} className="image-tile">
                <img src={r.dataUrl} alt={r.name} loading="lazy" />
                <figcaption>
                  <span className="tile-name" title={r.name}>{r.name}</span>
                  <button onClick={() => downloadOne(r)}><Download size={13} /> ダウンロード</button>
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

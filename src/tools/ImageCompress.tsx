import { useState } from "react";
import { Crown, FolderArchive } from "lucide-react";
import { useToast } from "../components/useToast";
import { useBilling } from "../components/BillingContext";
import FileDropZone from "../components/FileDropZone";
import { compressImage, downloadZip, readImageSize } from "../utils/converters";
import { saveAs } from "file-saver";
import { useProConsumption } from "../components/useProConsumption";
import { trackEvent } from "../lib/analytics";
import {
  BATCH_MEMORY_ERROR,
  IMAGE_SIZE_ERROR,
  batchMemoryOverLimit,
  imageTooLarge,
} from "../lib/imageGuard";

interface CompressedResult {
  original: File;
  compressed: File;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1024 / 1024).toFixed(2) + " MB";
}

export default function ImageCompress() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const consumePro = useProConsumption();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<CompressedResult[]>([]);
  const [quality, setQuality] = useState(0.7);
  const [p, setP] = useState(false);
  const [progress, setProgress] = useState("");

  const handle = (fs: File[]) => {
    setFiles(fs);
    setResults([]);
  };

  const compressAll = async () => {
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
    const done: CompressedResult[] = [];
    let failed = 0;
    let firstError = "";
    try {
      for (let i = 0; i < files.length; i++) {
        setProgress(`圧縮中 ${i + 1}/${files.length}...`);
        try {
          const compressed = await compressImage(files[i], quality, 1);
          done.push({ original: files[i], compressed });
        } catch (e: any) {
          failed++;
          if (!firstError) firstError = e.message || "圧縮に失敗しました";
        }
      }
      setResults(done);
      if (done.length) consumePro();
      if (done.length) trackEvent("conversion_success", { tool: "compress" });
      else if (failed) trackEvent("conversion_error", { tool: "compress" });
      if (failed) {
        toast("error", `${failed} 個のファイルで失敗しました。${firstError}`);
      } else if (done.length) {
        toast("success", `${done.length} 枚の画像を圧縮しました`);
      }
    } finally {
      setP(false);
      setProgress("");
    }
  };

  const downloadOne = (r: CompressedResult) => {
    saveAs(r.compressed, "compressed_" + r.compressed.name);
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
          data: new Uint8Array(await r.compressed.arrayBuffer()),
          name: "compressed_" + r.compressed.name,
        }))),
        "compressed-images.zip"
      );
      toast("success", "ZIPのダウンロードを開始しました");
    } catch (e: any) {
      toast("error", e.message || "ZIPのダウンロードに失敗しました");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>画像圧縮</h2>
      <p>画質を保ちながらファイルサイズを削減。JPEG、PNG、WebPとバッチ処理に対応。</p>
      <FileDropZone accept=".jpg,.jpeg,.png,.webp" multiple onFiles={handle} label="画像をここにドロップ" hint="1枚以上、各10MBまで" maxSizeMB={10} />
      {files.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
            {files.length} ファイルを選択
          </p>
          <div className="convert-controls">
            <span>品質: {Math.round(quality * 100)}%</span>
            <input type="range" min="0.1" max="1" step="0.05" value={quality} onChange={(e) => setQuality(+e.target.value)} />
          </div>
          <button onClick={compressAll} disabled={p} style={{ marginTop: 12 }}>
            {p ? progress || "圧縮中..." : files.length === 1 ? "画像を圧縮" : `${files.length}枚の画像を圧縮`}
          </button>
        </div>
      )}
      {p && !results.length && <div className="status"><div className="spinner" />{progress || "圧縮中..."}</div>}
      {results.length > 0 && (
        <>
          <div className="file-list">
            {results.map((r) => {
              const saved = r.original.size - r.compressed.size;
              const ratio = r.original.size ? Math.abs((saved / r.original.size) * 100).toFixed(0) : "0";
              return (
                <span key={r.original.name + r.original.lastModified}>
                  <span className="batch-file-name" title={r.original.name}>{r.original.name}</span>
                  <span className="batch-file-meta">
                    {formatBytes(r.original.size)} → {formatBytes(r.compressed.size)} ({saved >= 0 ? "-" : "+"}{ratio}%)
                  </span>
                  <button onClick={() => downloadOne(r)}>ダウンロード</button>
                </span>
              );
            })}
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
          </div>
        </>
      )}
    </div>
  );
}

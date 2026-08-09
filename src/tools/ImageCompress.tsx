import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { compressImage } from "../utils/converters";
import { saveAs } from "file-saver";

export default function ImageCompress() {
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [quality, setQuality] = useState(0.7);
  const [p, setP] = useState(false);

  const handle = async (fs: File[]) => setFile(fs[0]);

  const compress = async () => {
    if (!file) return;
    setP(true);
    try {
      const compressed = await compressImage(file, quality, 1);
      saveAs(compressed, "compressed_" + file.name);
      toast("success", "Image compressed successfully!");
    } catch (e: any) {
      toast("error", e.message || "Compression failed. The image file may be empty or corrupted.");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>Image Compress</h2>
      <p>Reduce image file size while keeping quality. Supports JPEG, PNG, WebP.</p>
      <FileDropZone accept=".jpg,.jpeg,.png,.webp" onFiles={handle} label="Drop image here" hint="Max 10MB per image" maxSizeMB={10} />
      {file && (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
            Selected: {file.name} ({(file.size / 1024 / 1024).toFixed(1)}MB)
          </p>
          <div className="convert-controls">
            <span>Quality: {Math.round(quality * 100)}%</span>
            <input type="range" min="0.1" max="1" step="0.05" value={quality} onChange={(e) => setQuality(+e.target.value)} />
          </div>
          <button onClick={compress} disabled={p} style={{ marginTop: 12 }}>
            {p ? "Compressing..." : "Compress Image"}
          </button>
        </div>
      )}
    </div>
  );
}

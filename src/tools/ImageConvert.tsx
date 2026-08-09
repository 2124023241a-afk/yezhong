import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { convertImage } from "../utils/converters";
import { saveAs } from "file-saver";

const F = ["png", "jpeg", "webp", "bmp"] as const;

export default function ImageConvert() {
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [fmt, setFmt] = useState<"png" | "jpeg" | "webp" | "bmp">("png");
  const [p, setP] = useState(false);

  const h = async (fs: File[]) => setFile(fs[0]);

  const conv = async () => {
    if (!file) return;
    setP(true);
    try {
      const blob = await convertImage(file, fmt);
      saveAs(blob, file.name.replace(/\.[^.]+$/, "." + fmt));
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>Image Convert</h2>
      <p>Convert between PNG, JPEG, WebP and BMP formats.</p>
      <FileDropZone accept=".png,.jpg,.jpeg,.webp,.bmp" onFiles={h} label="Drop image here" hint="PNG, JPEG, WebP, BMP" />
      {file && (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>Selected: {file.name}</p>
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
          <button onClick={conv} disabled={p} style={{ marginTop: 12 }}>
            {p ? "Converting..." : "Convert to " + fmt.toUpperCase()}
          </button>
        </div>
      )}
    </div>
  );
}

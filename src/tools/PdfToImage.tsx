import { useState } from "react";
import { Crown } from "lucide-react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { useBilling } from "../components/BillingContext";
import { pdfToImages, downloadZip } from "../utils/converters";

interface PageImage {
  dataUrl: string;
  index: number;
}

export default function PdfToImage() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [imgs, setImgs] = useState<PageImage[]>([]);
  const [p, setP] = useState(false);

  const h = async (fs: File[]) => {
    setP(true);
    try {
      setImgs(await pdfToImages(fs[0]));
    } catch (e: any) {
      toast("error", e.message);
    }
    setP(false);
  };

  const downloadAll = async () => {
    if (!hasZip) {
      openUpgrade();
      return;
    }
    setP(true);
    try {
      const files = await Promise.all(
        imgs.map(async (img) => ({
          data: new Uint8Array(await (await fetch(img.dataUrl)).arrayBuffer()),
          name: "page_" + (img.index + 1) + ".png",
        }))
      );
      await downloadZip(files, "pdf-pages.zip");
    } catch (e: any) {
      toast("error", e.message || "ZIP download failed");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF to Images</h2>
      <p>Render each PDF page as a high-resolution PNG image. 2x resolution for crisp output.</p>
      <FileDropZone accept=".pdf" onFiles={h} label="Drop PDF here" hint="PDF to high-res PNG images" />
      {p && <div className="status"><div className="spinner" />Rendering pages...</div>}
      {imgs.length > 0 && (
        <div>
          {hasZip ? (
            <button onClick={downloadAll} disabled={p}>Download all as ZIP ({imgs.length} pages)</button>
          ) : (
            <button className="btn-secondary" onClick={openUpgrade}>
              <Crown size={14} /> ZIP batch download is Pro
            </button>
          )}
          <div className="image-grid">
            {imgs.map((img) => (
              <div key={img.index}>
                <img src={img.dataUrl} alt={"Page " + (img.index + 1)} />
                <a href={img.dataUrl} download={"page_" + (img.index + 1) + ".png"}>Page {img.index + 1}</a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

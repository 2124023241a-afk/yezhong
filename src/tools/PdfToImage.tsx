import { useState } from "react";
import { Crown } from "lucide-react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { useBilling } from "../components/BillingContext";
import { pdfToImages, downloadZip } from "../utils/converters";
import { trackEvent } from "../lib/analytics";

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
      trackEvent("conversion_success", { tool: "pdf2img" });
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "pdf2img" });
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
      toast("error", e.message || "ZIPのダウンロードに失敗しました");
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>PDFを画像に変換</h2>
      <p>各ページを高解像度PNGに書き出します。くっきり見やすい2x解像度。</p>
      <FileDropZone accept=".pdf" onFiles={h} label="PDFをここにドロップ" hint="PDFを高解像度PNGに" />
      {p && <div className="status"><div className="spinner" />ページを描画中...</div>}
      {imgs.length > 0 && (
        <div>
          {hasZip ? (
            <button onClick={downloadAll} disabled={p}>すべてZIPでダウンロード（{imgs.length}ページ）</button>
          ) : (
            <button className="btn-secondary" onClick={openUpgrade}>
              <Crown size={14} /> ZIP一括ダウンロードはPro
            </button>
          )}
          <div className="image-grid">
            {imgs.map((img) => (
              <div key={img.index}>
                <img src={img.dataUrl} alt={img.index + 1 + "ページ"} />
                <a href={img.dataUrl} download={"page_" + (img.index + 1) + ".png"}>{img.index + 1}ページ</a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

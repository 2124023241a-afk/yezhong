import { useState } from "react";
import { Code2, Crown, Download, FolderArchive, Globe, ImageDown } from "lucide-react";
import { useToast } from "../components/Toast";
import { useBilling } from "../components/BillingContext";
import { downloadBlob, downloadDataUrl, downloadZip } from "../utils/converters";

interface ExtractedImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  name: string;
}

function collectPageImages(root?: Document | Element, resolveUrls = true): ExtractedImage[] {
  const doc: Document | Element = root || document;
  const items: ExtractedImage[] = [];
  const seen = new Set<string>();
  const push = (el: HTMLImageElement) => {
    let src = el.currentSrc || el.src || "";
    const srcset = el.getAttribute("srcset") || "";
    if (srcset) {
      let best = "";
      let bestW = 0;
      for (const part of srcset.split(",")) {
        const [url, desc = ""] = part.trim().split(/\s+/);
        if (!url) continue;
        const w = desc.endsWith("w") ? parseInt(desc, 10) || 0 : 0;
        if (w > bestW) { bestW = w; best = url; }
      }
      if (best) src = best;
    }
    if (!src) src = el.getAttribute("data-src") || el.getAttribute("data-original") || "";
    if (!src || src === "about:blank") return;
    if (/^data:image\/gif;base64,R0lGOD/i.test(src) && src.length < 500) return;
    if (resolveUrls) {
      try {
        const base = doc instanceof Document ? doc.baseURI : undefined;
        src = new URL(src, base).href;
      } catch { /* keep relative src as-is */ }
    }
    if (seen.has(src)) return;
    seen.add(src);
    let name = `image-${items.length + 1}.png`;
    try {
      const clean = src.split(/[?#]/)[0];
      const seg = decodeURIComponent(clean.split("/").filter(Boolean).pop() || "");
      if (seg && /\.\w{2,5}$/.test(seg)) name = seg;
    } catch { /* fall back to generated name */ }
    items.push({ src, alt: el.alt || "", width: el.naturalWidth || 0, height: el.naturalHeight || 0, name });
  };
  doc.querySelectorAll("img").forEach((el) => push(el as HTMLImageElement));
  return items;
}

function guessMime(src: string): string {
  if (src.startsWith("data:")) return src.slice(5, src.indexOf(";")) || "image/png";
  const ext = /\.(\w+)(\?|$)/i.exec(src)?.[1]?.toLowerCase() || "";
  const mime: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    gif: "image/gif", svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif",
  };
  return mime[ext] || "application/octet-stream";
}

async function fetchImage(src: string): Promise<Uint8Array> {
  const res = await fetch(src, { mode: "cors", credentials: "include" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return new Uint8Array(await res.arrayBuffer());
}

export default function WebImageExtractor() {
  const { toast } = useToast();
  const { isPro, isTrial, isTokenUser, tokenBalance, openUpgrade } = useBilling();
  const hasZip = isPro || isTrial || (isTokenUser && tokenBalance > 0);
  const [images, setImages] = useState<ExtractedImage[]>([]);
  const [sourceLabel, setSourceLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [minWidth, setMinWidth] = useState(0);
  const [htmlMode, setHtmlMode] = useState(false);
  const [htmlText, setHtmlText] = useState("");

  const isExtension = typeof chrome !== "undefined" && !!chrome?.tabs && !!chrome?.scripting && !!chrome?.runtime?.id;
  const min = minWidth || 0;
  const visible = images.filter((img) => !min || (img.width || 0) >= min);

  const extractFromTab = async () => {
    if (!isExtension) { toast("error", "This feature requires Chrome extension mode"); return; }
    setBusy(true);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || typeof tab.id !== "number") throw new Error("No active tab found");
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectPageImages });
      const list = (results?.[0]?.result || []) as ExtractedImage[];
      setImages(list);
      setSourceLabel(tab.title || "Current page");
      toast("success", list.length ? `Extracted ${list.length} image(s)` : "No images found on this page");
    } catch (e: any) {
      toast("error", e.message || "Extraction failed");
    }
    setBusy(false);
  };

  const parseHtml = () => {
    if (!htmlText.trim()) return;
    setBusy(true);
    try {
      const doc = new DOMParser().parseFromString(htmlText, "text/html");
      const list = collectPageImages(doc, false);
      setImages(list);
      setSourceLabel("HTML source");
      toast("success", list.length ? `Parsed ${list.length} image(s)` : "No images found in HTML");
    } catch (e: any) {
      toast("error", e.message || "Parse failed");
    }
    setBusy(false);
  };

  const downloadOne = async (img: ExtractedImage) => {
    try {
      if (img.src.startsWith("data:")) {
        downloadDataUrl(img.src, img.name);
      } else {
        downloadBlob(await fetchImage(img.src), img.name, guessMime(img.src));
      }
      toast("success", "Download started: " + img.name);
    } catch (e: any) {
      toast("error", "Download failed: " + (e.message || img.name));
    }
  };

  const downloadAll = async () => {
    if (!images.length) return;
    if (!hasZip) {
      openUpgrade();
      return;
    }
    setBusy(true);
    const files: { data: Uint8Array; name: string }[] = [];
    let failed = 0;
    for (const img of images) {
      try {
        const data = img.src.startsWith("data:")
          ? new Uint8Array(await (await fetch(img.src)).arrayBuffer())
          : await fetchImage(img.src);
        files.push({ data, name: img.name });
      } catch {
        failed++;
      }
    }
    setBusy(false);
    if (files.length) {
      await downloadZip(files, "web-images.zip");
      toast("success", `ZIP ready with ${files.length} image(s)` + (failed ? ` (${failed} failed)` : ""));
    } else {
      toast("error", "Nothing to download. Cross-origin images may be blocked.");
    }
  };

  return (
    <div className="tool-page">
      <h2>Web Image Extractor</h2>
      <p>Extract every image on the current page, prefer the highest-resolution srcset candidate, and download them individually or as a Pro ZIP archive.</p>

      <div className="tool-actions">
        <button onClick={extractFromTab} disabled={busy || !isExtension}>
          <Globe size={15} /> {busy ? "Working..." : "Extract from current page"}
        </button>
        <button className="btn-secondary" onClick={() => setHtmlMode(!htmlMode)}>
          <Code2 size={15} /> Paste HTML
        </button>
        {images.length > 0 && (
          hasZip ? (
            <button className="btn-secondary" onClick={downloadAll} disabled={busy}>
              <FolderArchive size={15} /> Download all as ZIP
            </button>
          ) : (
            <button className="btn-secondary" onClick={openUpgrade}>
              <Crown size={15} /> ZIP batch download is Pro
            </button>
          )
        )}
      </div>

      {!isExtension && (
        <div className="notice">
          Not in Chrome extension mode. Paste webpage HTML to parse images; extension mode can read the active tab directly.
        </div>
      )}

      {htmlMode && (
        <div className="html-source">
          <textarea
            value={htmlText}
            onChange={(e) => setHtmlText(e.target.value)}
            placeholder="Paste webpage HTML source..."
            rows={8}
          />
          <button onClick={parseHtml} disabled={busy || !htmlText.trim()}>
            <ImageDown size={15} /> Parse HTML images
          </button>
        </div>
      )}

      {images.length > 0 && (
        <div className="extract-results">
          <div className="extract-bar">
            <span className="extract-count">{sourceLabel} - {images.length} image(s)</span>
            <label className="filter-control">
              Min width
              <input type="number" min="0" value={minWidth} onChange={(e) => setMinWidth(+e.target.value)} />
            </label>
          </div>
          <div className="image-grid">
            {visible.map((img, i) => (
              <figure key={img.src + i} className="image-tile">
                <img src={img.src} alt={img.alt} loading="lazy" />
                <figcaption>
                  <span className="tile-name" title={img.src}>{img.name}</span>
                  <span className="tile-meta">
                    {img.width && img.height ? `${img.width} x ${img.height}` : "Unknown size"}
                  </span>
                  <button onClick={() => downloadOne(img)}>
                    <Download size={13} /> Download
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

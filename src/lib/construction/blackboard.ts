// 工事写真に黒板（工事名・日付・現場）を合成する。

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = dataUrl;
  });
}

export async function applyBlackboard(dataUrl: string, lines: string[]): Promise<string> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(img, 0, 0);

  const bw = img.width;
  const bh = Math.max(70, Math.round(img.height * 0.24));
  const y = img.height - bh;

  ctx.fillStyle = "rgba(24, 24, 24, 0.92)";
  ctx.fillRect(0, y, bw, bh);
  ctx.fillStyle = "#fff";
  const fs = Math.max(16, Math.round(img.width * 0.042));
  ctx.font = `bold ${fs}px "Hiragino Sans", "Yu Gothic", sans-serif`;
  ctx.textBaseline = "middle";
  const step = bh / Math.max(1, lines.length + 0.6);
  lines.forEach((line, i) => {
    ctx.fillText(line.slice(0, 24), 16, y + step * (i + 0.8));
  });

  return canvas.toDataURL("image/jpeg", 0.85);
}
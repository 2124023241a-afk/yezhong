export const MAX_IMAGE_DIMENSION = 10000;
export const MAX_IMAGE_PIXELS = 40_000_000;
export const MAX_BATCH_MEMORY_MB = 1500;

export const IMAGE_SIZE_ERROR =
  "画像サイズが大きすぎます（上限 10000×10000px または 4000万画素）。縮小してからお試しください。";
export const BATCH_MEMORY_ERROR =
  "選択した画像の推定メモリ使用量が 1.5GB を超えています。枚数を減らすか、画像を縮小してください。";

export function imageTooLarge(width: number, height: number): boolean {
  return (
    width <= 0 ||
    height <= 0 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  );
}

export function estimateDecodedBytes(width: number, height: number, bytesPerPixel = 4): number {
  return width * height * bytesPerPixel;
}

export function estimateBatchMemoryMB(sizes: { width: number; height: number }[]): number {
  const total = sizes.reduce(
    (sum, size) => sum + estimateDecodedBytes(size.width, size.height),
    0
  );
  return total / (1024 * 1024);
}

export function batchMemoryOverLimit(sizes: { width: number; height: number }[]): boolean {
  return estimateBatchMemoryMB(sizes) > MAX_BATCH_MEMORY_MB;
}

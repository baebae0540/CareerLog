// 올리기 전에 브라우저에서 사진을 줄인다 (상세 화면 사진, 등록 화면 캡처가 함께 쓴다).
import { fitWithin, formatBytes, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } from "./image-input";

export type PreparedImage = { blob: Blob; name: string; width: number; height: number };

/** 이 크기 이하이고 긴 변이 maxSide 이하면 원본 그대로 올린다 */
const KEEP_ORIGINAL_BYTES = 1.5 * 1024 * 1024;

type Options = { maxBytes?: number; maxSide?: number };

/** 큰 사진은 JPEG로 다시 저장한다. 그래도 maxBytes를 넘으면 조금씩 더 줄인다. */
export async function prepareImage(
  file: File,
  { maxBytes = MAX_IMAGE_BYTES, maxSide = MAX_IMAGE_SIDE }: Options = {},
): Promise<PreparedImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`열 수 없는 사진입니다: ${file.name} (PNG·JPG·WebP·GIF만 가능)`);
  }
  try {
    const original = { width: bitmap.width, height: bitmap.height };
    const target = fitWithin(original.width, original.height, maxSide);
    const needsResize = target.width < original.width;

    // GIF는 움직임이 사라지지 않게 원본 그대로
    if (file.type === "image/gif" || (!needsResize && file.size <= Math.min(KEEP_ORIGINAL_BYTES, maxBytes))) {
      if (file.size > maxBytes) {
        throw new Error(`사진이 너무 큽니다: ${file.name} (${formatBytes(file.size)}, 최대 ${formatBytes(maxBytes)})`);
      }
      return { blob: file, name: file.name, ...original };
    }

    for (const ratio of [1, 0.8, 0.6]) {
      const width = Math.max(1, Math.round(target.width * ratio));
      const height = Math.max(1, Math.round(target.height * ratio));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff"; // 투명한 PNG가 JPEG에서 검게 되지 않도록
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
      if (!blob) throw new Error(`사진을 변환하지 못했습니다: ${file.name}`);
      if (blob.size <= maxBytes) return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg", width, height };
    }
    throw new Error(`줄여도 너무 큰 사진입니다: ${file.name}`);
  } finally {
    bitmap.close();
  }
}

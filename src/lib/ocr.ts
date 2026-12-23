// 브라우저 안에서 캡처의 글자를 읽는다 (tesseract.js). 사진과 글자는 외부로 나가지 않는다.
// 실행 파일·언어 데이터는 scripts/ocr-assets.mjs가 public/ocr/에 복사해 둔 것을 쓴다.
import { splitColumns, type CaptureLine } from "./capture-parse";

/** iOS Safari의 캔버스 한도(약 1,677만 픽셀) 안쪽 */
const MAX_PIXELS = 16_000_000;
/** 세로로 긴 캡처는 폭의 이 배수 높이씩 나눠 읽는다 (캔버스 한도, 진행률 표시) */
const SLICE_ASPECT = 2.2;
/** 글자 줄 높이의 중간값이 이보다 작으면 2배로 키워 다시 읽는다 (1배율 화면 캡처) */
const SMALL_TEXT_HEIGHT = 22;
const MIN_CONFIDENCE = 50;

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

type Slice = { top: number; height: number };

function draw(bitmap: ImageBitmap, { top, height }: Slice, scale: number) {
  const fit = Math.min(scale, Math.sqrt(MAX_PIXELS / (bitmap.width * height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(bitmap.width * fit));
  canvas.height = Math.max(1, Math.floor(height * fit));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; // 투명한 PNG 배경
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, top, bitmap.width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** 글자 줄 한가운데가 잘리지 않게, 자를 자리 위쪽에서 색이 가장 고른 가로줄을 찾는다 */
function findCut(bitmap: ImageBitmap, target: number): number {
  const range = Math.min(200, Math.floor(target / 4));
  const top = target - range;
  const { data, width } = draw(bitmap, { top, height: range }, 1).getContext("2d")!.getImageData(0, 0, bitmap.width, range);
  let best = range - 1;
  let least = Infinity;
  for (let y = range - 1; y >= 0 && least > 0; y--) {
    let changes = 0;
    for (let x = 1; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.abs(data[i] - data[i - 4]) > 16) changes++;
    }
    if (changes < least) [best, least] = [y, changes];
  }
  return top + best;
}

function slices(bitmap: ImageBitmap): Slice[] {
  const size = Math.round(bitmap.width * SLICE_ASPECT);
  const result: Slice[] = [];
  let top = 0;
  // 마지막 조각이 너무 작아지지 않게 1.3배까지는 한 번에
  while (bitmap.height - top > size * 1.3) {
    const cut = findCut(bitmap, top + size);
    result.push({ top, height: cut - top });
    top = cut;
  }
  result.push({ top, height: bitmap.height - top });
  return result;
}

/** 사진마다 글자 줄 목록을 돌려준다. 줄 높이는 그 사진의 중간값에 대한 비율 (제목 찾기용) */
export async function readCaptures(
  files: Blob[],
  onProgress: (done: number, total: number) => void,
): Promise<CaptureLine[][]> {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const base = `${window.location.origin}/ocr`;
  const worker = await createWorker(["kor", "eng"], OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    workerBlobURL: false,
  });
  try {
    // 여러 모드를 비교한 결과: 자동(3)은 제목을 빠뜨리고, 흩어진 글자(11)는 한 줄을 조각낸다
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN });

    const read = async (bitmap: ImageBitmap, slice: Slice, scale: number) => {
      const { data } = await worker.recognize(draw(bitmap, slice, scale), {}, { text: false, blocks: true });
      return (data.blocks ?? [])
        .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
        .filter((l) => l.confidence >= MIN_CONFIDENCE && l.text.trim().length > 1)
        .map((l) => ({ text: l.text.trim(), height: l.bbox.y1 - l.bbox.y0 }));
    };
    const middle = (lines: CaptureLine[]) => median(lines.map((l) => l.height));

    const results: CaptureLine[][] = [];
    for (const [n, file] of files.entries()) {
      const bitmap = await createImageBitmap(file);
      try {
        const parts = slices(bitmap);
        const lines: CaptureLine[] = [];
        let scale = 1;
        for (const [i, part] of parts.entries()) {
          let found = await read(bitmap, part, scale);
          // 배율은 첫 조각에서 정하고 나머지도 같게 읽는다 (줄 높이를 서로 비교할 수 있게)
          if (i === 0 && middle(found) < SMALL_TEXT_HEIGHT) {
            scale = 2;
            found = await read(bitmap, part, scale);
          }
          lines.push(...found);
          onProgress(n + (i + 1) / parts.length, files.length);
        }
        const mid = middle(lines) || 1;
        results.push(lines.flatMap((l) => splitColumns({ text: l.text, height: l.height / mid })));
      } finally {
        bitmap.close();
      }
    }
    return results;
  } finally {
    await worker.terminate();
  }
}

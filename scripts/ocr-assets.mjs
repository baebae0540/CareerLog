// 글자 인식(OCR) 파일을 node_modules에서 public/ocr/로 복사한다 (커밋 안 함, dev·build 전에 자동 실행).
// tesseract.js는 기본으로 외부 CDN에서 받는데, 우리 서버에서 내려주면 외부 접속이 전혀 없다.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "ocr");
mkdirSync(out, { recursive: true });

const tesseract = dirname(require.resolve("tesseract.js/package.json"));
// core는 tesseract.js의 의존성이라 그쪽 기준으로 찾는다 (pnpm은 최상위에 두지 않는다)
const core = dirname(createRequire(join(tesseract, "package.json")).resolve("tesseract.js-core/package.json"));

const files = [
  join(tesseract, "dist", "worker.min.js"),
  // 브라우저가 지원하는 것 하나만 받아 간다
  ...["", "-simd", "-relaxedsimd"].map((v) => join(core, `tesseract-core${v}-lstm.wasm.js`)),
  ...["kor", "eng"].map((lang) =>
    join(dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`)), "4.0.0_best_int", `${lang}.traineddata.gz`),
  ),
];
for (const file of files) copyFileSync(file, join(out, file.split(/[\\/]/).at(-1)));

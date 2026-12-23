"use client";

// 등록 화면의 '캡처로 채우기'. 캡처를 받아 브라우저 안에서 글자를 읽고 폼을 채운다.
// 캡처는 등록할 때 지원 건의 사진으로 함께 저장된다 (저장은 ApplicationForm).
import { useEffect, useRef, useState } from "react";
import { cleanLine, parseCapture, type CaptureFields, type CaptureLine } from "@/lib/capture-parse";
import { formatBytes, IMAGE_TYPES, MAX_CAPTURE_SIDE, MAX_CAPTURES, MAX_UPLOAD_BATCH_BYTES } from "@/lib/image-input";
import { readCaptures } from "@/lib/ocr";
import { prepareImage, type PreparedImage } from "@/lib/prepare-image";
import { cardClass, linkButtonClass, secondaryButtonClass } from "./ui";

type Props = {
  today: string;
  maxBytes: number;
  disabled: boolean;
  captures: PreparedImage[];
  onCapturesChange: (next: PreparedImage[]) => void;
  /** force: 사용자가 직접 고른 값이라 이미 적힌 칸도 바꾼다 */
  onFill: (fields: CaptureFields, force?: boolean) => void;
};

const FIELD_NAMES: [keyof CaptureFields, string][] = [
  ["company", "회사"],
  ["position", "포지션"],
  ["appliedAt", "지원일"],
  ["source", "지원 경로"],
  ["jobUrl", "공고 링크"],
  ["memo", "메모(역·업무·우대사항 등)"],
];

export function CaptureReader({ today, maxBytes, disabled, captures, onCapturesChange, onFill }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // 캡처마다 읽은 줄 (사진을 빼면 함께 뺀다)
  const [lines, setLines] = useState(new Map<PreparedImage, CaptureLine[]>());
  const busy = progress !== null || disabled;
  const full = captures.length >= MAX_CAPTURES;
  const allLines = captures.flatMap((c) => lines.get(c) ?? []);
  const choices = [...new Set(allLines.map((l) => cleanLine(l.text)))].filter((t) => t.length > 1 && t.length <= 100);

  async function add(files: File[]) {
    const picked = files.filter((f) => f.type.startsWith("image/"));
    if (picked.length === 0 || busy) return;
    setError(null);
    setNotice(null);
    if (captures.length + picked.length > MAX_CAPTURES) {
      setError(`캡처는 ${MAX_CAPTURES}장까지 넣을 수 있습니다. 나머지는 등록한 뒤 상세 화면에서 올려 주세요.`);
      return;
    }
    try {
      setProgress("캡처 준비 중…");
      const prepared: PreparedImage[] = [];
      for (const file of picked) prepared.push(await prepareImage(file, { maxBytes, maxSide: MAX_CAPTURE_SIDE }));
      const next = [...captures, ...prepared];
      const total = next.reduce((sum, c) => sum + c.blob.size, 0);
      if (total > MAX_UPLOAD_BATCH_BYTES) {
        throw new Error(
          `캡처를 합친 크기가 너무 큽니다 (${formatBytes(total)}, 최대 ${formatBytes(MAX_UPLOAD_BATCH_BYTES)}). 나머지는 등록한 뒤 상세 화면에서 올려 주세요.`,
        );
      }
      onCapturesChange(next);

      setProgress("글자 읽는 중… (처음에는 조금 더 걸립니다)");
      try {
        // 줄이기 전 원본으로 읽어야 정확하다
        const read = await readCaptures(picked, (done, total) =>
          setProgress(`글자 읽는 중… ${Math.round((done / total) * 100)}%`),
        );
        const merged = new Map(lines);
        prepared.forEach((p, i) => merged.set(p, read[i]));
        setLines(merged);
        const found = parseCapture(next.flatMap((c) => merged.get(c) ?? []), today);
        const names = FIELD_NAMES.filter(([key]) => found[key]).map(([, name]) => name);
        if (names.length > 0) onFill(found);
        setNotice(
          names.length > 0
            ? `읽은 항목: ${names.join(", ")}. 틀릴 수 있으니 확인하고 등록하세요.`
            : "채울 내용을 찾지 못했습니다. 아래에 직접 입력해 주세요.",
        );
      } catch (e) {
        console.error(e);
        throw new Error("글자를 읽지 못했습니다. 캡처는 그대로 저장되니 내용은 직접 입력해 주세요.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "캡처를 넣지 못했습니다.");
    } finally {
      setProgress(null);
    }
  }

  // 회사 칸에 커서가 있는 채로 붙여넣는 일이 많아서 입력 칸에서도 받는다. 글자가 함께 있으면 보통 붙여넣기.
  const addRef = useRef(add);
  useEffect(() => {
    addRef.current = add;
  });
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length === 0 || e.clipboardData?.getData("text/plain")) return;
      e.preventDefault();
      void addRef.current(files);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  return (
    <section
      aria-label="캡처로 채우기"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(false);
        void add(Array.from(e.dataTransfer.files));
      }}
      className={`${cardClass} flex flex-col gap-3 p-5 transition-colors sm:p-6 ${
        dragging ? "bg-blue-50 ring-2 ring-blue-400 dark:bg-blue-950/40" : ""
      }`}
    >
      <div>
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">캡처로 채우기</h2>
        <p className="mt-1 text-xs leading-5 text-zinc-500">
          채용공고나 지원 완료 화면을 올리면 회사·포지션을 읽어 채우고, 가까운 역·담당업무·우대사항 등은 메모에 정리합니다. 등록하면 캡처도 사진으로 저장됩니다.
        </p>
      </div>

      {captures.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {captures.map((c, i) => (
            <li key={i} className="relative">
              <Thumbnail blob={c.blob} label={`캡처 ${i + 1}`} />
              <button
                type="button"
                disabled={busy}
                onClick={() => onCapturesChange(captures.filter((x) => x !== c))}
                aria-label={`캡처 ${i + 1} 빼기`}
                className="absolute -top-2 -right-2 inline-flex size-6 items-center justify-center rounded-full bg-zinc-800 text-sm text-white hover:bg-zinc-700 disabled:opacity-60"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy || full}
          className={`${secondaryButtonClass} h-9 px-3`}
        >
          {captures.length > 0 ? "캡처 추가" : "캡처 고르기"}
        </button>
        <span role="status" className="text-xs text-zinc-500">
          {progress ?? notice ?? "끌어 놓거나 붙여넣기(⌘/Ctrl+V)도 됩니다"}
        </span>
        <input
          ref={inputRef}
          type="file"
          accept={IMAGE_TYPES.join(",")}
          multiple
          hidden
          onChange={(e) => {
            void add(Array.from(e.currentTarget.files ?? []));
            e.currentTarget.value = ""; // 같은 파일을 다시 골라도 동작하도록
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {choices.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-medium text-zinc-600 dark:text-zinc-400">
            잘못 채워졌다면 읽은 글자에서 고르기 ({choices.length}줄)
          </summary>
          <ul className="mt-2 max-h-64 divide-y divide-zinc-100 overflow-auto rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {choices.map((text) => (
              <li key={text} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 break-words text-zinc-700 dark:text-zinc-300">{text}</span>
                <button type="button" disabled={busy} onClick={() => onFill({ company: text }, true)} className={linkButtonClass}>
                  회사로
                </button>
                <button type="button" disabled={busy} onClick={() => onFill({ position: text }, true)} className={linkButtonClass}>
                  포지션으로
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Thumbnail({ blob, label }: { blob: Blob; label: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 아직 올리지 않은 브라우저 안의 사진
    <img ref={ref} alt={label} className="size-20 rounded-lg border border-zinc-200 bg-zinc-100 object-cover object-top dark:border-zinc-800 dark:bg-zinc-900" />
  );
}

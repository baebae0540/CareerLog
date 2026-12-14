"use client";

// 지원 목록 회사명 검색. 입력하면 0.3초 뒤(엔터는 바로) 주소의 ?q=를 바꾸고, 서버가 다시 거른다.
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ApplicationStatus } from "@/db/schema";
import { inputClass } from "@/components/ui";
import { listHref, parseQuery, QUERY_MAX_LENGTH, type StaleDays } from "@/lib/list-query";

const DEBOUNCE_MS = 300;

export function ListSearch({ q, status, stale }: { q?: string; status?: ApplicationStatus; stale?: StaleDays }) {
  const router = useRouter();
  const [value, setValue] = useState(q ?? "");
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // 마지막으로 이 입력 칸이 요청한 검색어. 그 결과가 도착해도 입력값은 건드리지 않는다
  // (기다리는 동안 더 지우거나 쓴 글자가 예전 검색어로 되돌아가지 않게).
  const [sentQ, setSentQ] = useState(q);

  // 뒤로 가기 등 바깥에서 주소의 검색어가 바뀌었을 때만 입력값을 맞춘다.
  // 입력 중인 값과 다듬은 결과가 같으면 그대로 둔다 (끝의 공백이 지워지지 않게).
  const [prevQ, setPrevQ] = useState(q);
  if (prevQ !== q) {
    setPrevQ(q);
    if (q !== sentQ && !pending) {
      setSentQ(q);
      if (parseQuery(value) !== q) setValue(q ?? "");
    }
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  function apply(next: string) {
    clearTimeout(timer.current);
    const nextQ = parseQuery(next);
    if (nextQ === sentQ) return;
    setSentQ(nextQ);
    startTransition(() => router.replace(listHref({ status, q: nextQ, stale }), { scroll: false }));
  }

  function onChange(next: string) {
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(next), DEBOUNCE_MS);
  }

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        apply(value);
      }}
    >
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="9" cy="9" r="6" />
        <path d="m13.5 13.5 4 4" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        aria-label="회사명 검색"
        placeholder="회사명 검색"
        maxLength={QUERY_MAX_LENGTH}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // 한글 조합 중 엔터는 글자 확정용이라 제출하지 않는다
          if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
        }}
        aria-busy={pending}
        className={`${inputClass} px-9 [&::-webkit-search-cancel-button]:appearance-none`}
      />
      {value && (
        <button
          type="button"
          aria-label="검색 지우기"
          onClick={() => {
            setValue("");
            apply("");
          }}
          className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          ✕
        </button>
      )}
    </form>
  );
}

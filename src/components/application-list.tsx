"use client";

// 지원 목록 (클라이언트). 평소엔 누르면 상세로 가는 목록이고,
// '선택'을 누르면 체크 상자로 여러 건을 골라 한 번에 불합격 처리한다 (진행 중·보류인 건만).
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { rejectApplications } from "@/app/(app)/applications/actions";
import type { ApplicationStatus } from "@/db/schema";
import { StatusBadge } from "@/components/status-badge";
import { cardClass, dangerButtonClass, inputClass, linkButtonClass, secondaryButtonClass } from "@/components/ui";
import { isRejectable } from "@/lib/list-query";

export type ListItem = {
  id: number;
  company: string;
  position: string;
  source: string | null;
  status: ApplicationStatus;
  /** "2026.11.03 지원" 또는 "지원 전" */
  appliedLabel: string;
};

const DEFAULT_NOTE = "응답 없음";

export function ApplicationList({
  items,
  selectAllOnStart,
  todayLabel,
}: {
  items: ListItem[];
  /** 오래된 지원 필터를 켠 상태면 선택 모드를 켤 때 처리할 수 있는 건을 모두 골라 둔다 */
  selectAllOnStart: boolean;
  /** 이력에 남을 변경일 (확인창에 표시) */
  todayLabel: string;
}) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string>();

  const rejectableIds = items.filter((a) => isRejectable(a.status)).map((a) => a.id);
  // 필터가 바뀌어 목록에서 빠진 건은 선택에서도 뺀다
  const chosen = rejectableIds.filter((id) => selected.has(id));
  const allChosen = rejectableIds.length > 0 && chosen.length === rejectableIds.length;

  function start() {
    setNotice(undefined);
    setSelected(new Set(selectAllOnStart ? rejectableIds : []));
    setSelecting(true);
  }

  function stop() {
    setSelecting(false);
    setSelected(new Set());
  }

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center justify-between gap-3 text-sm">
        {selecting ? (
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="size-4 accent-blue-600"
              checked={allChosen}
              disabled={rejectableIds.length === 0}
              onChange={() => setSelected(new Set(allChosen ? [] : rejectableIds))}
            />
            전체 선택 <span className="font-normal text-zinc-500">({rejectableIds.length}건 중 {chosen.length}건)</span>
          </label>
        ) : (
          <span className="text-zinc-500">{items.length}건</span>
        )}
        {selecting ? (
          <button type="button" onClick={stop} className={linkButtonClass + " text-sm"}>
            취소
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            disabled={rejectableIds.length === 0}
            title={rejectableIds.length === 0 ? "진행 중·보류인 지원이 없습니다" : undefined}
            className={`${secondaryButtonClass} h-8 px-3`}
          >
            선택해서 불합격 처리
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-lg bg-zinc-100 px-4 py-2.5 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          {notice}
        </p>
      )}

      <ul className={`${cardClass} divide-y divide-zinc-200 dark:divide-zinc-800 ${selecting ? "mb-20" : ""}`}>
        {items.map((a) =>
          selecting ? (
            <li key={a.id}>
              <label
                className={`flex items-center gap-4 px-4 py-3 ${
                  isRejectable(a.status)
                    ? `cursor-pointer ${selected.has(a.id) ? "bg-blue-50/70 dark:bg-blue-950/40" : "hover:bg-zinc-50 dark:hover:bg-zinc-900"}`
                    : "cursor-not-allowed opacity-45"
                }`}
              >
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-blue-600"
                  checked={selected.has(a.id)}
                  disabled={!isRejectable(a.status)}
                  onChange={() => toggle(a.id)}
                  aria-label={`${a.company} 선택`}
                />
                <Row item={a} />
              </label>
            </li>
          ) : (
            <li key={a.id}>
              <Link href={`/applications/${a.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900">
                <Row item={a} />
              </Link>
            </li>
          ),
        )}
      </ul>

      {selecting && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <span className="text-sm">
              <strong className="tabular-nums">{chosen.length}</strong>건 선택됨
            </span>
            <button type="button" disabled={chosen.length === 0} onClick={() => setConfirming(true)} className={dangerButtonClass}>
              불합격 처리
            </button>
          </div>
        </div>
      )}

      {confirming && (
        <RejectDialog
          items={items.filter((a) => chosen.includes(a.id))}
          todayLabel={todayLabel}
          onClose={() => setConfirming(false)}
          onDone={(message) => {
            setConfirming(false);
            stop();
            setNotice(message);
          }}
        />
      )}
    </div>
  );
}

function Row({ item: a }: { item: ListItem }) {
  return (
    <>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{a.company}</p>
        <p className="truncate text-sm text-zinc-500">
          {a.position}
          {a.source && <span className="text-zinc-400"> · {a.source}</span>}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <StatusBadge status={a.status} />
        <span className="text-xs text-zinc-400">{a.appliedLabel}</span>
      </div>
    </>
  );
}

const PREVIEW_COUNT = 5;

function RejectDialog({
  items,
  todayLabel,
  onClose,
  onDone,
}: {
  items: ListItem[];
  todayLabel: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState(DEFAULT_NOTE);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function submit() {
    setError(undefined);
    startTransition(async () => {
      const result = await rejectApplications(
        items.map((a) => a.id),
        note,
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onDone(
        `${result.changed}건을 불합격으로 바꿨습니다.` +
          (result.skipped ? ` ${result.skipped}건은 그 사이 상태가 바뀌었거나 없어서 건너뛰었습니다.` : ""),
      );
    });
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
      aria-labelledby="reject-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/40 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
    >
      <form
        method="dialog"
        className="flex flex-col gap-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 id="reject-title" className="text-lg font-bold">
          {items.length}건을 불합격으로 바꿀까요?
        </h2>
        <ul className="flex flex-col gap-1 text-sm text-zinc-600 dark:text-zinc-300">
          {items.slice(0, PREVIEW_COUNT).map((a) => (
            <li key={a.id} className="truncate">
              · {a.company} <span className="text-zinc-400">{a.position}</span>
            </li>
          ))}
          {items.length > PREVIEW_COUNT && <li className="text-zinc-400">외 {items.length - PREVIEW_COUNT}건</li>}
        </ul>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">메모 (모든 건에 같이 남깁니다)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={inputClass} autoFocus />
        </label>
        <p className="text-xs text-zinc-500">
          변경일은 오늘({todayLabel})로 기록합니다. 되돌리려면 지원 건 상세에서 가장 최근 이력을 삭제하세요.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={pending} onClick={() => ref.current?.close()} className={secondaryButtonClass}>
            취소
          </button>
          <button type="submit" disabled={pending} className={dangerButtonClass}>
            {pending ? "처리 중…" : "불합격 처리"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

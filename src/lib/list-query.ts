// 지원 목록 주소(?status=·?q=·?stale=) 다루기. 회사명 검색어 다듬기, LIKE 패턴, 오래된 지원 기준, 필터 링크 주소.
import type { ApplicationStatus } from "@/db/schema";
import { addDays } from "@/lib/dates";

export const QUERY_MAX_LENGTH = 50;

/** 주소의 검색어 → 앞뒤 공백을 뺀 문자열 (비었거나 여러 개면 undefined, 최대 50자) */
export function parseQuery(value: string | string[] | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const q = value.trim().slice(0, QUERY_MAX_LENGTH).trim();
  return q || undefined;
}

/** 부분 일치 LIKE 패턴. %·_·\는 글자 그대로 찾도록 이스케이프한다 (Postgres 기본 이스케이프 문자 \) */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** 오래된 지원 필터에서 고를 수 있는 기간 (지원일로부터 며칠 넘게 지났는지) */
export const STALE_DAYS = [30, 60, 90] as const;
export type StaleDays = (typeof STALE_DAYS)[number];

/** 주소의 ?stale= 값 → 기간 (모르는 값이면 undefined) */
export function parseStale(value: string | string[] | undefined): StaleDays | undefined {
  return STALE_DAYS.find((d) => String(d) === value);
}

/** 오래된 지원 기준일: 지원일이 이 날짜 이전(같은 날 포함)이면 n일 넘게 지난 것 */
export function staleCutoff(today: string, days: StaleDays): string {
  return addDays(today, -days);
}

/** 한 번에 불합격으로 바꿀 수 있는 상태 (진행 중 단계와 보류). 오래된 지원 필터도 이 상태만 본다 */
export const REJECTABLE_STATUSES: readonly ApplicationStatus[] = ["applied", "document_passed", "interview", "final", "on_hold"];

export function isRejectable(status: ApplicationStatus): boolean {
  return REJECTABLE_STATUSES.includes(status);
}

export type ListFilter = { status?: ApplicationStatus; q?: string; stale?: StaleDays };

/** 지원 목록 주소 (상태 필터·검색어·오래된 지원 기간을 함께 유지) */
export function listHref({ status, q, stale }: ListFilter): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  if (stale) params.set("stale", String(stale));
  const s = params.toString();
  return s ? `/?${s}` : "/";
}

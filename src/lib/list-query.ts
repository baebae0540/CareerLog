// 지원 목록 주소(?status=·?q=) 다루기. 회사명 검색어 다듬기, LIKE 패턴, 필터 링크 주소.
import type { ApplicationStatus } from "@/db/schema";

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

/** 지원 목록 주소 (상태 필터와 검색어를 함께 유지) */
export function listHref({ status, q }: { status?: ApplicationStatus; q?: string }): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  const s = params.toString();
  return s ? `/?${s}` : "/";
}

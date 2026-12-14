import { describe, expect, it } from "vitest";
import { BULK_REJECT_MAX, isBeforeInterview, parseBulkReject, parseCreateForm, parseId, parseStatusChangeForm, parseUpdateForm } from "./application-input";

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const valid = {
  company: "  토스  ",
  position: "백엔드 개발자",
  jobUrl: "https://toss.im/career/job/123",
  source: "원티드",
  appliedAt: "2026-11-06",
  memo: "추천인: 김OO",
  status: "applied",
};

describe("parseCreateForm", () => {
  it("올바른 입력은 앞뒤 공백을 지우고 통과한다", () => {
    const r = parseCreateForm(form(valid));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.company).toBe("토스");
      expect(r.data.status).toBe("applied");
    }
  });

  it("선택 항목이 비어 있으면 null이 된다", () => {
    const r = parseCreateForm(form({ company: "A", position: "B", status: "interested" }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data).toMatchObject({ jobUrl: null, source: null, appliedAt: null, memo: null });
    }
  });

  it("필수 항목이 비면 필드별 오류와 입력값을 돌려준다", () => {
    const r = parseCreateForm(form({ ...valid, company: "   ", position: "" }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      // 받침에 맞는 조사
      expect(r.state.errors?.company).toBe("회사를 입력하세요");
      expect(r.state.errors?.position).toBe("포지션을 입력하세요");
      expect(r.state.values?.memo).toBe(valid.memo); // 다시 채우기용
    }
  });

  it("http(s)가 아닌 링크는 거부한다", () => {
    for (const jobUrl of ["javascript:alert(1)", "toss.im", "ftp://x.com"]) {
      const r = parseCreateForm(form({ ...valid, jobUrl }));
      expect(r.ok, jobUrl).toBe(false);
    }
  });

  it("없는 날짜와 잘못된 상태는 거부한다", () => {
    expect(parseCreateForm(form({ ...valid, appliedAt: "2026-02-30" })).ok).toBe(false);
    expect(parseCreateForm(form({ ...valid, status: "hacked" })).ok).toBe(false);
  });
});

describe("관심 = 지원 전", () => {
  it("관심 상태로 등록하면 지원일이 있어도 비운다", () => {
    const r = parseCreateForm(form({ ...valid, status: "interested", appliedAt: "2026-11-06" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.appliedAt).toBeNull();
  });
  it("다른 상태는 지원일을 유지한다", () => {
    const r = parseCreateForm(form({ ...valid, status: "interview" }));
    expect(r.ok && r.data.appliedAt).toBe("2026-11-06");
  });
});

describe("parseStatusChangeForm", () => {
  it("올바른 입력", () => {
    const r = parseStatusChangeForm(form({ toStatus: "interview", changedOn: "2026-11-06", note: " 1차 " }));
    expect(r).toEqual({ ok: true, data: { toStatus: "interview", changedOn: "2026-11-06", note: "1차" } });
  });
  it("메모는 비우면 null", () => {
    const r = parseStatusChangeForm(form({ toStatus: "offer", changedOn: "2026-11-06" }));
    expect(r.ok && r.data.note).toBeNull();
  });
  it("변경일은 필수이고 실제 날짜여야 한다", () => {
    expect(parseStatusChangeForm(form({ toStatus: "offer", changedOn: "" })).ok).toBe(false);
    expect(parseStatusChangeForm(form({ toStatus: "offer", changedOn: "2026-02-30" })).ok).toBe(false);
  });
  it("없는 상태는 거부", () => {
    const r = parseStatusChangeForm(form({ toStatus: "hired", changedOn: "2026-11-06" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.state.errors?.toStatus).toBeDefined();
  });
});

describe("parseUpdateForm", () => {
  it("상태 값은 무시한다 (상태는 changeStatus로만 변경)", () => {
    const r = parseUpdateForm(form({ ...valid, status: "offer" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect("status" in r.data).toBe(false);
  });
});

describe("parseId", () => {
  it("양의 정수만 통과", () => {
    expect(parseId("12")).toBe(12);
    expect(parseId("0")).toBeNull();
    expect(parseId("-1")).toBeNull();
    expect(parseId("1.5")).toBeNull();
    expect(parseId("abc")).toBeNull();
    expect(parseId("9999999999")).toBeNull();
  });
});

describe("isBeforeInterview", () => {
  it("관심·지원·서류 통과만 면접 이전", () => {
    expect(["interested", "applied", "document_passed"].every((s) => isBeforeInterview(s as never))).toBe(true);
    expect(["interview", "final", "offer", "rejected", "on_hold"].some((s) => isBeforeInterview(s as never))).toBe(false);
  });
});

describe("parseBulkReject", () => {
  it("id 목록과 메모 (중복 id는 하나로, 메모 앞뒤 공백 제거)", () => {
    expect(parseBulkReject({ ids: [3, 1, 3], note: " 응답 없음 " })).toEqual({
      ok: true,
      data: { ids: [3, 1], note: "응답 없음" },
    });
  });
  it("메모를 비우면 null", () => {
    expect(parseBulkReject({ ids: [1], note: "" })).toEqual({ ok: true, data: { ids: [1], note: null } });
  });
  it("빈 목록·잘못된 id·한도 초과·긴 메모는 거절", () => {
    expect(parseBulkReject({ ids: [], note: "" }).ok).toBe(false);
    expect(parseBulkReject({ ids: [0], note: "" }).ok).toBe(false);
    expect(parseBulkReject({ ids: [1.5], note: "" }).ok).toBe(false);
    expect(parseBulkReject({ ids: "1", note: "" }).ok).toBe(false);
    expect(parseBulkReject({ ids: Array.from({ length: BULK_REJECT_MAX + 1 }, (_, i) => i + 1), note: "" }).ok).toBe(false);
    expect(parseBulkReject({ ids: [1], note: "가".repeat(1001) }).ok).toBe(false);
  });
});

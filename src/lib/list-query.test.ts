import { describe, expect, it } from "vitest";
import { isRejectable, likePattern, listHref, parseQuery, parseStale, staleCutoff } from "./list-query";

describe("parseQuery", () => {
  it("앞뒤 공백을 빼고, 비었으면 undefined", () => {
    expect(parseQuery("  토스 ")).toBe("토스");
    expect(parseQuery("   ")).toBeUndefined();
    expect(parseQuery("")).toBeUndefined();
    expect(parseQuery(undefined)).toBeUndefined();
  });
  it("여러 값이면 무시", () => {
    expect(parseQuery(["a", "b"])).toBeUndefined();
  });
  it("50자로 자른다", () => {
    expect(parseQuery("가".repeat(60))).toBe("가".repeat(50));
  });
});

describe("likePattern", () => {
  it("부분 일치 패턴", () => {
    expect(likePattern("토스")).toBe("%토스%");
  });
  it("%·_·\\를 이스케이프한다", () => {
    expect(likePattern("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
  });
});

describe("listHref", () => {
  it("값이 없으면 /", () => {
    expect(listHref({})).toBe("/");
  });
  it("상태만, 검색어만, 둘 다", () => {
    expect(listHref({ status: "interview" })).toBe("/?status=interview");
    expect(listHref({ q: "토스 뱅크" })).toBe("/?q=%ED%86%A0%EC%8A%A4+%EB%B1%85%ED%81%AC");
    expect(listHref({ status: "applied", q: "a&b" })).toBe("/?status=applied&q=a%26b");
  });
  it("오래된 지원 기간도 함께", () => {
    expect(listHref({ stale: 30 })).toBe("/?stale=30");
    expect(listHref({ status: "interview", q: "a", stale: 90 })).toBe("/?status=interview&q=a&stale=90");
  });
});

describe("parseStale", () => {
  it("30·60·90만 받는다", () => {
    expect(parseStale("30")).toBe(30);
    expect(parseStale("90")).toBe(90);
    expect(parseStale("45")).toBeUndefined();
    expect(parseStale("030")).toBeUndefined();
    expect(parseStale(undefined)).toBeUndefined();
    expect(parseStale(["30", "60"])).toBeUndefined();
  });
});

describe("staleCutoff", () => {
  it("오늘에서 n일 전 (달·해 경계)", () => {
    expect(staleCutoff("2026-12-14", 30)).toBe("2026-11-14");
    expect(staleCutoff("2026-03-01", 30)).toBe("2026-01-30");
    expect(staleCutoff("2027-01-15", 60)).toBe("2026-11-16");
  });
});

describe("isRejectable", () => {
  it("진행 중 단계와 보류만", () => {
    expect(isRejectable("applied")).toBe(true);
    expect(isRejectable("final")).toBe(true);
    expect(isRejectable("on_hold")).toBe(true);
    expect(isRejectable("interested")).toBe(false);
    expect(isRejectable("offer")).toBe(false);
    expect(isRejectable("rejected")).toBe(false);
  });
});

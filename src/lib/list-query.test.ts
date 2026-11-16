import { describe, expect, it } from "vitest";
import { likePattern, listHref, parseQuery } from "./list-query";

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
});

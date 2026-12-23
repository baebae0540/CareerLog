import { describe, expect, it } from "vitest";
import { cleanLine, parseCapture, splitColumns, type CaptureLine } from "./capture-parse";

const TODAY = "2026-12-24";
/** "1.8|제목" = 보통 글자의 1.8배 크기 */
const lines = (...rows: string[]): CaptureLine[] =>
  rows.map((r) => {
    const m = /^([\d.]+)\|(.*)$/.exec(r);
    return m ? { height: Number(m[1]), text: m[2] } : { height: 1, text: r };
  });

describe("parseCapture", () => {
  it("원티드형: 회사 · 지역 · 경력 줄과 큰 제목", () => {
    const input = lines(
      "1.2|wanted 채용 이력서 교육ㆍ이벤트 콘텐츠 소셜",
      "가온테크 ㆍ 서울 강남구 ㆍ 경력 3-8년",
      "1.8|백엔드 개발자 (Java/Spring)",
      "1.3|포지션 상세",
      "가온테크는 물류 데이터를 다루는 스타트업입니다.",
      "1.2|마감일",
      "2027.01.15",
    );
    expect(parseCapture(input, TODAY)).toEqual({
      company: "가온테크",
      position: "백엔드 개발자 (Java/Spring)",
      source: "원티드",
      memo: "공고 마감일: 2027.01.15",
    });
  });

  it("사람인형: (주)와 [회사] 제목, 접수 기간의 마지막 날짜가 마감일", () => {
    const input = lines(
      "1.5|사람인 채용정보 기업ㆍ연봉 커뮤니티",
      "(주)한빛소프트랩. 관심기업",
      "1.7|[한빛소프트랩] 프론트엔드 개발자 경력 채용",
      "경력",
      "모집부문",
      "웹 프론트엔드",
      "접수기간 시작일 2026.12.10 09:00 마감일 2026.12.31 23:59",
    );
    expect(parseCapture(input, TODAY)).toEqual({
      company: "한빛소프트랩",
      position: "프론트엔드 개발자",
      source: "사람인",
      memo: "공고 마감일: 2026.12.31",
    });
  });

  it("모바일: 제목 바로 위가 회사명, 시계는 무시", () => {
    const input = lines("9:41", "오름페이", "1.5|데이터 엔지니어", "서울 송파구 ㆍ경력 5년 이상 ㆍ정규직", "1.3|주요 업무");
    expect(parseCapture(input, TODAY)).toEqual({ company: "오름페이", position: "데이터 엔지니어" });
  });

  it("지원 완료 화면: 이름표가 같은 줄이거나 다음 줄이어도 읽는다", () => {
    const expected = {
      company: "새벽랩스",
      position: "Product Designer",
      appliedAt: "2026-12-21",
      jobUrl: "https://careers.example.com/jobs/1234",
    };
    const url = "https://careers.example.com/jobs/1234";
    expect(
      parseCapture(lines("1.7|지원이 완료되었습니다", "회사명: 주식회사 새벽랩스", "포지션: Product Designer", "지원일: 2026.12.21", url), TODAY),
    ).toEqual(expected);
    expect(
      parseCapture(lines("1.7|지원이 완료되었습니다", "회사명:", "주식회사 새벽랩스", "포지션:", "Product Designer", "지원일:", "2026.12.21", url), TODAY),
    ).toEqual(expected);
  });

  it("마감일을 지원일로 쓰지 않고, 미래·없는 날짜 지원일은 버린다", () => {
    expect(parseCapture(lines("마감일 2026.12.20"), TODAY).appliedAt).toBeUndefined();
    expect(parseCapture(lines("지원일 2027.01.02"), TODAY).appliedAt).toBeUndefined();
    expect(parseCapture(lines("지원일 2026.02.30"), TODAY).appliedAt).toBeUndefined();
    expect(parseCapture(lines("지원일 2026년 12월 3일"), TODAY).appliedAt).toBe("2026-12-03");
  });

  it("주소창 주소로 링크와 지원 경로를 채운다 (점핏은 사람인과 구분)", () => {
    expect(parseCapture(lines("www.wanted.co.kr/wd/12345"), TODAY)).toMatchObject({
      jobUrl: "https://www.wanted.co.kr/wd/12345",
      source: "원티드",
    });
    expect(parseCapture(lines("jumpit.saramin.co.kr/position/1"), TODAY).source).toBe("점핏");
    expect(parseCapture(lines("example.com/jobs"), TODAY).jobUrl).toBeUndefined();
  });

  it("읽을 것이 없으면 빈 결과", () => {
    expect(parseCapture([], TODAY)).toEqual({});
    expect(parseCapture(lines("안녕하세요"), TODAY)).toEqual({});
  });
});

it("cleanLine: 가운뎃점 통일, 글머리 기호 제거", () => {
  expect(cleanLine("ㆍ  Java ∙ Spring  ")).toBe("Java · Spring");
  expect(cleanLine("ㅎㅇ Java, Spring")).toBe("Java, Spring");
  expect(cleanLine("« AWS 운영")).toBe("AWS 운영");
  expect(cleanLine("o Kafka")).toBe("Kafka");
  expect(cleanLine("oracle 경험")).toBe("oracle 경험");
});

it("splitColumns: 표의 옆 칸을 나눠 이름표 → 값으로 읽는다", () => {
  const cells = splitColumns({ text: "근무형태         정규직                 모집부문 _웹 프론트엔드", height: 1 });
  expect(cells.map((c) => c.text)).toEqual(["근무형태", "정규직", "모집부문 _웹 프론트엔드"]);
  const row = splitColumns({ text: "회사명      오름페이      모집부문      _웹 프론트엔드", height: 1 });
  expect(parseCapture(row, TODAY)).toEqual({ position: "웹 프론트엔드" });
});

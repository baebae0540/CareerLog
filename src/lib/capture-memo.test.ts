import { describe, expect, it } from "vitest";
import { buildMemo, findSections, findSkills, findStations, type MemoLine } from "./capture-memo";

/** "- 내용" = 글머리 기호가 있던 줄 */
const lines = (...rows: string[]): MemoLine[] =>
  rows.map((r) => ({ text: r.replace(/^- /, ""), bullet: r.startsWith("- "), height: 1 }));

describe("findStations", () => {
  it("역 이름과 도보 시간", () => {
    expect(findStations(["2호선 강남역 도보 5분, 신논현역 도보 약 10분"])).toEqual(["강남역 도보 5분", "신논현역 도보 10분"]);
    expect(findStations(["을지로3가역 1번 출구에서 3분 거리"])).toEqual(["을지로3가역"]);
    expect(findStations(["근무지역", "서울 강남구 테헤란로 (역삼역)"])).toEqual(["역삼역"]);
    expect(findStations(["수영역 인근"])).toEqual(["수영역"]);
  });
  it("같은 역은 한 번, 도보 시간이 있는 쪽을 남긴다", () => {
    expect(findStations(["판교역 근처", "판교역에서 도보 7분"])).toEqual(["판교역 도보 7분"]);
  });
  it("역으로 끝나는 보통 낱말과 역할·역량은 무시", () => {
    expect(findStations(["근무지역: 서울", "업무영역 확대, 인근 지역", "통역 가능자, 도보 이동", "근처 동료의 역할과 핵심역량"])).toEqual([]);
    expect(findStations(["서울역 프로젝트 경험"])).toEqual([]); // 위치 이야기가 아님
  });
});

describe("findSections", () => {
  it("구역별로 모으고 다른 제목에서 끝낸다", () => {
    const s = findSections(
      lines("소개 문구", "주요업무", "- 서버 개발", "- API 설계", "[자격요건]", "- Java 3년", "■ 우대사항", "- AWS 경험", "혜택 및 복지", "- 간식"),
    );
    expect(Object.fromEntries(s)).toEqual({ 담당업무: ["서버 개발", "API 설계"], 자격요건: ["Java 3년"], 우대사항: ["AWS 경험"] });
  });
  it("줄바꿈된 항목을 잇고, 겹친 캡처의 같은 줄은 한 번만", () => {
    const s = findSections(
      lines("우대조건", "- 대용량 트래픽을 처리하는 분산 시스템을 설계하고", "운영한 경험", "- 영어 가능", "9:41", "- 영어 가능"),
    );
    expect(s.get("우대사항")).toEqual(["대용량 트래픽을 처리하는 분산 시스템을 설계하고 운영한 경험", "영어 가능"]);
  });
  it("제목 옆에 내용이 붙은 경우, 말로 된 제목", () => {
    const s = findSections(lines("우대사항: 정보처리기사", "경력", "3년", "이런 분을 찾고 있어요", "- 협업을 즐기는 분"));
    expect(Object.fromEntries(s)).toEqual({ 우대사항: ["정보처리기사"], 자격요건: ["협업을 즐기는 분"] });
  });
});

it("findSkills: 긴 이름 우선, 나온 순서, 낱말 경계", () => {
  expect(findSkills("Spring Boot와 java, C++ / Node.js, MySQL")).toEqual(["Spring Boot", "Java", "C++", "Node.js", "MySQL"]);
  expect(findSkills("Google go-to-market, JavaScript")).toEqual(["JavaScript"]);
});

describe("buildMemo", () => {
  it("첫 줄은 가까운 역", () => {
    const memo = buildMemo(lines("담당업무", "- Kotlin 서버 개발", "근무지", "강남역 도보 5분"), "2027-01-15");
    expect(memo).toBe("가까운 역: 강남역 도보 5분\n공고 마감일: 2027.01.15\n\n[담당업무]\n- Kotlin 서버 개발\n\n[스킬]\nKotlin");
  });
  it("기술스택 구역이 있으면 스킬을 따로 모으지 않고, 찾은 게 없으면 undefined", () => {
    expect(buildMemo(lines("자격요건", "- Java", "기술스택", "Java, AWS"), undefined)).toBe("[자격요건]\n- Java\n\n[기술스택]\n- Java, AWS");
    expect(buildMemo(lines("안녕하세요"), undefined)).toBeUndefined();
  });
});

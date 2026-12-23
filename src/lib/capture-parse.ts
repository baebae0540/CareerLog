// 채용공고 캡처에서 읽은 글자 줄 → 등록 폼에 채울 값 (순수 함수).
// 규칙으로 추정하는 것이라 틀릴 수 있다. 화면에서 사용자가 확인한 뒤 저장한다.
import { buildMemo } from "./capture-memo";
import { isValidYmd } from "./dates";

/** height: 그 사진의 보통 글자 높이에 대한 비율 (제목은 1보다 크다) */
export type CaptureLine = { text: string; height: number };

/** 표의 옆 칸은 넓은 공백으로 이어져 나온다 ("모집부문      웹 프론트엔드") → 칸마다 한 줄로 */
export function splitColumns(line: CaptureLine): CaptureLine[] {
  return line.text
    .split(/\s{3,}/)
    .filter((text) => text.trim() !== "")
    .map((text) => ({ text, height: line.height }));
}

export type CaptureFields = {
  company?: string;
  position?: string;
  source?: string;
  jobUrl?: string;
  appliedAt?: string;
  memo?: string;
};

// 이름은 등록 폼의 지원 경로 제안과 같게 (통계에서 같은 경로로 묶이도록)
const SITES: { name: string; host: string; word: RegExp }[] = [
  { name: "원티드", host: "wanted.co.kr", word: /^(wanted|원티드)(?![a-z가-힣])/i },
  { name: "사람인", host: "saramin.co.kr", word: /^(saramin|사람인)(?![a-z가-힣])/i },
  { name: "잡코리아", host: "jobkorea.co.kr", word: /^(jobkorea|잡코리아)(?![a-z가-힣])/i },
  { name: "링크드인", host: "linkedin.com", word: /^(linkedin|링크드인)(?![a-z가-힣])/i },
  { name: "리멤버", host: "rememberapp.co.kr", word: /^(remember|리멤버)(?![a-z가-힣])/i },
  { name: "점핏", host: "jumpit.saramin.co.kr", word: /^(jumpit|점핏)(?![a-z가-힣])/i },
];

const COMPANY_LABEL = /^(?:회사명|기업명|회사|기업|company)\s*(?:[:：]\s*(.*))?$/i;
const POSITION_LABEL =
  /^(?:지원\s?|채용\s?|모집\s?)?(?:포지션|직무|부문|분야|position)(?:명)?\s*(?:[:：]\s*(.*))?$/i;
const APPLIED_LABEL = /(?:지원\s?(?:완료\s?)?(?:일시|일자|날짜|일)|applied\s?on)/i;
const DEADLINE_LABEL = /(?:마감\s?(?:일시|일자|일)?|접수\s?기간)/;

const ROLE =
  /개발|엔지니어|디자이너|기획|매니저|마케터|마케팅|분석가|연구원|리더|리드|담당자|아키텍트|컨설턴트|백엔드|프론트엔드|풀스택|영업|인사|회계|운영자|developer|engineer|designer|manager|analyst|scientist|architect|\bP[MO]\b|\bQA\b|devops|\bSRE\b/i;
const LEGAL = /\(\s?주\s?\)|㈜|주식회사|유한회사|\(\s?유\s?\)/;
const REGION =
  /(?:^|\s)(서울|경기|인천|부산|대구|대전|광주|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주|재택|원격)|경력|신입/;

// 회사·제목이 될 수 없는 줄 (메뉴, 구역 제목, 버튼, 안내 문구)
const NOISE =
  /^(?:채용|채용\s?정보|이력서|기업|커뮤니티|로그인|회원가입|포지션\s?상세|상세\s?정보|주요\s?업무|담당\s?업무|자격\s?요건|지원\s?자격|우대\s?사항|혜택.*|복지.*|기술\s?스택.*|채용\s?전형|전형\s?절차|마감일|근무\s?(?:지역|지|형태|조건)|급여|학력|경력|고용\s?형태|입사\s?지원|지원하기|즉시\s?지원|공유.*|북마크|스크랩|팔로우|관심\s?기업|목록|뒤로|홈|검색)$/;
const SENTENCE = /(?:니다|세요|습니까|어요|아요)[.!?]?$|완료|축하/;

/** 글머리 기호. OCR은 "•"를 *, +, ㆍ, «, e, o, ㅎ 등으로 읽는다. 글자로 읽힌 것은 뒤에 공백이 있을 때만 */
const BULLET = /^\s*(?:[ㆍ∙•‧・·*＊+_\-–|▪■●○«»°]+\s*|[eoO©ㄱ-ㅎ]{1,2}\s+)+/;

/** OCR이 여러 모양으로 읽는 가운뎃점을 통일하고 앞쪽 글머리 기호를 뗀다 */
export function cleanLine(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[ㆍ∙•‧・]/g, "·")
    .replace(/\s+/g, " ")
    .replace(BULLET, "")
    .replace(/[\s|·]+$/, "")
    .trim();
}

function cleanCompany(text: string): string | undefined {
  const name = text
    .split(/\s?[·|]\s?/)[0]
    .replace(new RegExp(LEGAL, "g"), " ")
    .replace(/\s*(?:관심\s?기업|팔로우|기업\s?정보)\s*$/, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,[\]]+|[\s.,[\]]+$/g, "");
  return name.length > 0 && name.length <= 100 ? name : undefined;
}

function cleanPosition(text: string): string | undefined {
  let name = text.replace(/^(?:\[[^\]]*\]\s*)+/, "");
  // "프론트엔드 개발자 경력 채용" → "프론트엔드 개발자"
  for (let prev = ""; prev !== name; ) {
    prev = name;
    name = name.replace(/\s+(?:경력|신입|정규직|계약직|채용|모집|공고|채용\s?공고)(?:\s?[/·]\s?(?:경력|신입))?$/, "").trim();
  }
  return name.length > 0 && name.length <= 100 ? name : undefined;
}

function findDate(text: string, last = false): string | undefined {
  const dates = [...text.matchAll(/(20\d{2})\s?[.\-/년]\s?(\d{1,2})\s?[.\-/월]\s?(\d{1,2})/g)]
    .map(([, y, m, d]) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`)
    .filter(isValidYmd);
  return last ? dates.at(-1) : dates[0];
}

/** 이름표가 있는 값. "회사명: 토스"는 같은 줄, "회사명:" 뒤에는 다음 줄 */
function labeled(lines: string[], label: RegExp, needColon: boolean): string | undefined {
  for (const [i, line] of lines.entries()) {
    const m = label.exec(line);
    if (!m || (needColon && !/[:：]/.test(line))) continue;
    const value = m[1] || lines[i + 1];
    if (value && !NOISE.test(value) && !/[:：]$/.test(value)) return value;
  }
}

/** 이름표 뒤의 날짜 (같은 줄 또는 다음 줄). 이름표 앞의 날짜는 다른 항목의 것이라 보지 않는다 */
function labeledDate(lines: string[], label: RegExp, last = false): string | undefined {
  for (const [i, line] of lines.entries()) {
    const m = label.exec(line);
    if (!m) continue;
    const date = findDate(line.slice(m.index), last) ?? findDate(lines[i + 1] ?? "", last);
    if (date) return date;
  }
}

function findUrl(lines: string[]): string | undefined {
  for (const line of lines) {
    const full = /https?:\/\/[^\s"'<>]+\.[^\s"'<>]+/i.exec(line)?.[0];
    if (full && URL.canParse(full)) return full;
    // 주소창은 https://를 숨긴다 → 아는 채용 사이트일 때만 붙인다
    const bare = /(?:[\w-]+\.)+(?:co\.kr|com)\/[^\s"'<>]+/i.exec(line)?.[0];
    if (bare && SITES.some((s) => bare.toLowerCase().split("/")[0].endsWith(s.host))) return `https://${bare}`;
  }
}

function findSource(lines: string[], url: string | undefined): string | undefined {
  const host = url ? new URL(url).hostname : "";
  // 점핏(jumpit.saramin…)은 사람인 주소에도 맞으므로 긴 주소부터 본다
  const byLength = SITES.toSorted((a, b) => b.host.length - a.host.length);
  const byHost = byLength.find((s) => host === s.host || host.endsWith(`.${s.host}`));
  if (byHost) return byHost.name;
  // 로고는 화면 위쪽에 있다 (본문에 나오는 사이트 이름은 무시)
  const top = lines.slice(0, 5);
  return SITES.find((s) => top.some((l) => s.word.test(l)))?.name;
}

/** 읽은 줄에서 값을 추정한다. 찾지 못한 칸은 넣지 않는다. today보다 늦은 지원일은 버린다. */
export function parseCapture(input: CaptureLine[], today: string): CaptureFields {
  const rows = input
    .map((l) => ({ text: cleanLine(l.text), height: l.height, bullet: BULLET.test(l.text) }))
    .filter((l) => l.text.length > 1);
  const lines = rows.map((r) => r.text);

  const usable = (text: string) =>
    !NOISE.test(text) &&
    !SENTENCE.test(text) &&
    !SITES.some((s) => s.word.test(text)) &&
    !COMPANY_LABEL.test(text) &&
    !POSITION_LABEL.test(text) &&
    !/https?:|^[\d\s:.,%/-]+$/.test(text);

  // 제목: 위쪽에서 가장 큰 글자. 직무 단어가 있으면 가산점
  let titleIndex = -1;
  let best = 0;
  for (const [i, row] of rows.entries()) {
    if (i >= 25 || row.height < 1.15 || !usable(row.text)) continue;
    const score = row.height * (ROLE.test(row.text) ? 1.6 : 1);
    if (score > best) [titleIndex, best] = [i, score];
  }
  const title = titleIndex >= 0 ? lines[titleIndex] : undefined;

  const position =
    labeled(lines, POSITION_LABEL, true) ??
    (title && ROLE.test(title) ? title : undefined) ??
    labeled(lines, POSITION_LABEL, false) ??
    title;

  const bracket = title && /^\[([^\]]+)\]/.exec(title)?.[1];
  // 제목 바로 위·아래의 짧은 줄 (공고 화면은 대개 회사명이 제목에 붙어 있다)
  const near =
    titleIndex >= 0
      ? [lines[titleIndex - 1], lines[titleIndex + 1]].find(
          (l) => l && l.length <= 60 && usable(l) && !REGION.test(l.split("·")[0]) && !findDate(l),
        )
      : undefined;
  const company =
    labeled(lines, COMPANY_LABEL, true) ??
    lines.slice(0, 25).find((l) => LEGAL.test(l) && l.length <= 40 && !SENTENCE.test(l) && l !== title) ??
    (bracket && !REGION.test(bracket) ? bracket : undefined) ??
    // "가온테크 · 서울 강남구 · 경력 3-8년"
    lines.slice(0, 25).find((l) => {
      const [first, ...rest] = l.split(/\s?·\s?/);
      return rest.some((r) => REGION.test(r)) && first.length > 1 && !REGION.test(first) && usable(first);
    }) ??
    near;

  const jobUrl = findUrl(lines);
  const appliedAt = labeledDate(lines, APPLIED_LABEL);
  const deadline = labeledDate(lines, DEADLINE_LABEL, true);

  const fields: CaptureFields = {
    company: company && cleanCompany(company),
    position: position && cleanPosition(position),
    source: findSource(lines, jobUrl),
    jobUrl,
    appliedAt: appliedAt && appliedAt <= today ? appliedAt : undefined,
    memo: buildMemo(rows, deadline),
  };
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v)) as CaptureFields;
}

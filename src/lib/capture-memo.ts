// 채용공고에서 읽은 줄 → 메모에 적을 내용 (순수 함수): 가까운 역, 마감일, 담당업무·자격요건·우대사항·기술스택.

export type MemoLine = {
  /** 글머리 기호를 뗀 글자 */
  text: string;
  /** 글머리 기호로 시작한 줄인지 */
  bullet: boolean;
  /** 보통 글자에 대한 높이 비율 */
  height: number;
};

// ── 가까운 역 ─────────────────────────────────────────

// "강남역", "을지로3가역", "총신대입구(이수)역". 뒤에 다른 낱말이 이어지면(역량, 역할) 역이 아니다
const STATION = /([가-힣]{2,}(?:\d가)?(?:\([가-힣]+\))?역)(?=$|[^가-힣]|에서|에|과|와|이|은|까지|근처|인근|부근|도보|출구|세권)/g;
/** 역 이름이 아니라 보통 낱말 (수영역·대구역 같은 실제 역은 남긴다) */
const NOT_STATION = /^(?!(?:수영|남영|대구|동대구|서대구)역$).*(?:영역|지역|구역|통역|번역|용역|내역|광역|권역)$|^(?:무역|방역|검역|병역|면역|현역|하역|교역)$/;
const STATION_CONTEXT = /호선|분당선|중앙선|경의선|공항철도|지하철|전철|도보|출구|역세권|인근|근처|부근|거리|근무\s?(?:지|위치|장소)|위치|주소/;
const WALK = /도보\s?(?:로\s?)?(?:약\s?)?(\d{1,2})\s?분/;

/** 역 이름과 (있으면) 도보 시간. 지도 검색이 아니라 캡처에 적힌 것만 찾는다 */
export function findStations(lines: string[]): string[] {
  const found = new Map<string, string>();
  for (const [i, line] of lines.entries()) {
    // "근무지역" 다음 줄에 값이 오는 표도 있어서 바로 앞줄까지 본다
    if (!STATION_CONTEXT.test(line) && !STATION_CONTEXT.test(lines[i - 1] ?? "")) continue;
    const matches = [...line.matchAll(STATION)].filter(([, name]) => !NOT_STATION.test(name));
    for (const [n, m] of matches.entries()) {
      // 도보 시간은 다음 역 이름이 나오기 전까지에서 찾는다
      const minutes = WALK.exec(line.slice(m.index, matches[n + 1]?.index))?.[1];
      const label = minutes ? `${m[1]} 도보 ${minutes}분` : m[1];
      if (!found.has(m[1]) || (minutes && found.get(m[1]) === m[1])) found.set(m[1], label);
    }
  }
  return [...found.values()].slice(0, 3);
}

// ── 구역 (담당업무 등) ─────────────────────────────────

const SECTIONS = [
  { name: "담당업무", heading: /^(?:주요\s?업무|담당\s?업무|업무\s?내용|직무\s?내용|하는\s?일|(?:이런|어떤)\s?(?:일|업무)[를을]?\s?.{0,10}|합류하(?:면|시면)\s?.{0,12}업무.{0,8}|responsibilities|what you.?ll do)$/i },
  { name: "자격요건", heading: /^(?:(?:지원\s?)?자격\s?(?:요건|조건)?|필수\s?(?:요건|조건|사항|역량)|이런\s?분[을이과]?\s?(?:찾|원|기다|모|함께|필요).{0,12}|requirements|qualifications)$/i },
  { name: "우대사항", heading: /^(?:우대\s?(?:사항|조건|요건|역량)?|이런\s?(?:분|경험).{0,8}(?:더|좋|우대).{0,10}|preferred(?: qualifications)?|nice to have)$/i },
  { name: "기술스택", heading: /^(?:(?:주요\s?|사용\s?|필요\s?)?(?:기술\s?스택|기술|스킬|기술\s?[·/]\s?툴|스택)(?:\s?[·/]\s?툴)?|tech(?:nical)?\s?stack|skills?)$/i },
] as const;

/** 구역이 끝나는 다른 제목·버튼 */
const STOP =
  /^(?:혜택.*|복지.*|복리\s?후생|채용\s?(?:전형|절차)|전형\s?(?:절차|방법)|(?:접수|마감|모집)\s?(?:기간|일|방법|인원|부문|분야)?|근무\s?(?:지역|지|위치|장소|형태|조건|시간|환경)|고용\s?형태|급여|연봉|학력|경력|직급|태그|회사\s?소개|기업\s?정보|팀\s?소개|포지션\s?상세|유의\s?사항|기타\s?사항|제출\s?서류|공유.*|북마크|스크랩|지원하기|입사\s?지원|상세\s?정보\s?더\s?보기|더\s?보기|접기|추천\s?공고.*)$/;

const bare = (text: string) => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

const MAX_ITEMS = 15;
/** 이보다 긴 줄 다음에 글머리 기호 없는 줄이 오면 줄바꿈된 것으로 보고 잇는다 */
const WRAPPED_LENGTH = 25;

export function findSections(lines: MemoLine[]): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;
  let bulleted = false;

  for (const { text, bullet, height } of lines) {
    // "우대사항: 정보처리기사"처럼 제목 옆에 내용이 붙기도 한다
    const [, head, rest] = /^([^:：]{2,20})[:：]\s*(.*)$/.exec(text) ?? [null, text, ""];
    const section = SECTIONS.find((s) => s.heading.test(bare(head)));
    if (section) {
      current = sections.get(section.name) ?? [];
      sections.set(section.name, current);
      bulleted = false;
      if (rest) current.push(rest);
      continue;
    }
    if (!current) continue;
    if (STOP.test(bare(head)) || height >= 1.6) {
      current = null;
      continue;
    }
    if (!/\p{L}{2}/u.test(text)) continue; // 시계·숫자·기호 조각
    if (bullet) bulleted = true;
    const last = current.at(-1);
    if (last && bulleted && !bullet && last.length >= WRAPPED_LENGTH) current[current.length - 1] = `${last} ${text}`;
    // 스크롤하며 겹쳐 찍은 캡처의 같은 줄은 한 번만
    else if (!current.includes(text)) current.push(text);
  }
  return new Map([...sections].filter(([, items]) => items.length > 0).map(([name, items]) => [name, items.slice(0, MAX_ITEMS)]));
}

// ── 스킬 낱말 ─────────────────────────────────────────

const SKILLS = [
  "Java", "Kotlin", "Spring Boot", "Spring", "JPA", "Python", "Django", "FastAPI", "Flask", "Node.js", "NestJS", "Express",
  "JavaScript", "TypeScript", "React Native", "React", "Next.js", "Vue", "Angular", "Svelte", "HTML", "CSS", "Tailwind",
  "C++", "C#", ".NET", "Go", "Golang", "Rust", "PHP", "Laravel", "Ruby", "Scala", "Swift", "SwiftUI", "Flutter", "Dart", "Android", "iOS",
  "MySQL", "PostgreSQL", "Oracle", "MariaDB", "MongoDB", "Redis", "Elasticsearch", "SQL", "NoSQL", "RDBMS", "Kafka", "RabbitMQ",
  "Spark", "Airflow", "Hadoop", "BigQuery", "Snowflake", "dbt", "Tableau", "Power BI", "Excel", "Google Analytics", "GA4",
  "AWS", "GCP", "Azure", "Docker", "Kubernetes", "Terraform", "Jenkins", "GitHub Actions", "CI/CD", "Linux", "Git",
  "GraphQL", "REST API", "gRPC", "MSA", "TensorFlow", "PyTorch", "LLM", "Figma", "Photoshop", "Illustrator", "Jira", "Confluence", "Notion", "Slack",
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** 본문에 나온 스킬 이름. "Spring Boot"가 있으면 그 안의 "Spring"은 따로 세지 않는다 */
export function findSkills(text: string): string[] {
  let rest = text;
  const found: { name: string; at: number }[] = [];
  for (const name of SKILLS.toSorted((a, b) => b.length - a.length)) {
    // Go는 "go"·"GO"와 헷갈려서 대소문자를 가린다
    const pattern = new RegExp(`(?<![A-Za-z0-9.+#])${escape(name)}(?![A-Za-z0-9+#])`, name === "Go" ? "g" : "gi");
    const at = rest.search(pattern);
    if (at < 0) continue;
    found.push({ name, at });
    rest = rest.replace(pattern, (m) => " ".repeat(m.length)); // 자리를 유지해 나온 순서를 지킨다
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.name);
}

// ── 메모 ──────────────────────────────────────────────

/** 메모 칸 한도(5000자)보다 여유 있게 */
const MAX_MEMO = 4000;

/** 첫 줄은 항상 가까운 역 (찾았을 때). 아무것도 없으면 undefined */
export function buildMemo(lines: MemoLine[], deadline: string | undefined): string | undefined {
  const stations = findStations(lines.map((l) => l.text));
  const sections = findSections(lines);
  const top = [
    stations.length > 0 && `가까운 역: ${stations.join(", ")}`,
    deadline && `공고 마감일: ${deadline.replaceAll("-", ".")}`,
  ].filter(Boolean);

  const blocks = SECTIONS.flatMap(({ name }) => {
    const items = sections.get(name);
    return items ? [`[${name}]\n${items.map((t) => `- ${t}`).join("\n")}`] : [];
  });
  // 기술스택 구역이 따로 없으면 업무·자격·우대 내용에서 스킬 이름을 모은다
  if (!sections.has("기술스택")) {
    const skills = findSkills([...sections.values()].flat().join("\n"));
    if (skills.length > 0) blocks.push(`[스킬]\n${skills.join(", ")}`);
  }
  const memo = [top.join("\n"), ...blocks].filter(Boolean).join("\n\n");
  return memo ? memo.slice(0, MAX_MEMO) : undefined;
}

// pnpm db:dump: Neon DB의 모든 데이터를 복구 가능한 SQL 파일 하나로 받아 둔다.
// 맥·윈도우 공통 (pg_dump 같은 외부 프로그램이 필요 없다. 앱이 쓰는 neon 드라이버로 읽는다).
//
// 왜: 무료 플랜의 복구 창(restore window)이 6시간뿐이라 그 안에 알아채지 못한
// 실수는 Neon 쪽에서 되돌릴 수 없다. 로컬과 운영이 같은 DB를 쓰므로 더 위험하다.
//
// 옵션
//   --out <경로>       저장 위치 (기본 backups/careerlog-YYYYMMDD-HHMM.sql)
//   --no-images        사진 바이트를 뺀다 (파일을 작게)
//   --include-demo     체험(demo) 계정 데이터도 담는다 (기본은 제외)
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import { neon } from "@neondatabase/serverless";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const withImages = !has("--no-images");
const withDemo = has("--include-demo");

config({ path: ".env.local", quiet: true });
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL이 없습니다. .env.local을 확인하세요.");
  process.exit(1);
}
const sql = neon(url);

// 한국 시간 기준 파일명 (YYYYMMDD-HHMM)
const seoul = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString();
const stamp = `${seoul.slice(0, 10).replaceAll("-", "")}-${seoul.slice(11, 16).replace(":", "")}`;
const outPath = path.resolve(option("--out") ?? path.join("backups", `careerlog-${stamp}.sql`));

/** SQL 리터럴로 바꾼다. 값은 전부 여기를 거친다. */
function literal(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  if (Buffer.isBuffer(value)) return `decode('${value.toString("hex")}', 'hex')`;
  if (value instanceof Date) return `'${value.toISOString()}'`;
  // 문자열(숫자형 id·날짜·enum 포함): 홑따옴표만 겹쳐 주면 된다
  // (Postgres 기본 standard_conforming_strings=on이라 백슬래시는 글자 그대로)
  return `'${String(value).replaceAll("'", "''")}'`;
}

// 부모 → 자식 순서. 복구할 때 외래 키가 걸리지 않도록 이 순서를 지킨다.
// dateColumns: date 칸. 드라이버가 Date로 바꾸면 한국 날짜가 하루 밀리므로
// (2026-11-23 → 2026-11-22T15:00Z) SELECT에서 ::text로 그대로 꺼낸다.
const tables = [
  { name: "accounts", columns: ["id", "kind", "created_at", "expires_at"] },
  {
    name: "applications",
    columns: [
      "id", "account_id", "company", "position", "job_url", "source",
      "status", "applied_at", "memo", "created_at", "updated_at",
    ],
    dateColumns: ["applied_at"],
  },
  {
    name: "status_changes",
    columns: ["id", "application_id", "from_status", "to_status", "note", "changed_on", "changed_at"],
    dateColumns: ["changed_on"],
  },
  {
    name: "events",
    columns: ["id", "application_id", "kind", "title", "starts_at", "all_day", "memo", "done", "created_at"],
  },
  {
    name: "application_images",
    columns: ["id", "application_id", "mime", ...(withImages ? ["data"] : []), "size", "width", "height", "created_at"],
  },
];

/** 체험 계정을 제외하는 조건 (계정 → 지원 건 → 하위 테이블 경로로 좁힌다) */
function demoFilter(table) {
  if (withDemo) return "";
  if (table === "accounts") return " where kind = 'owner'";
  if (table === "applications") {
    return " where account_id in (select id from accounts where kind = 'owner')";
  }
  return ` where application_id in (
    select ap.id from applications ap
    join accounts a on a.id = ap.account_id
    where a.kind = 'owner'
  )`;
}

const lines = [];
const counts = {};

for (const { name, columns, dateColumns = [] } of tables) {
  const selected = columns
    .map((c) => (dateColumns.includes(c) ? `${c}::text as ${c}` : c))
    .join(", ");
  const query = `select ${selected} from ${name}${demoFilter(name)} order by id`;
  const rows = await sql.query(query);
  counts[name] = rows.length;

  lines.push(`-- ${name} (${rows.length}행)`);
  if (rows.length === 0) {
    lines.push("");
    continue;
  }
  for (const row of rows) {
    const values = columns.map((c) => literal(row[c])).join(", ");
    // 같은 id가 이미 있으면 건너뛴다 (덮어쓰지 않는다)
    lines.push(`INSERT INTO ${name} (${columns.join(", ")}) VALUES (${values}) ON CONFLICT (id) DO NOTHING;`);
  }
  lines.push("");
}

// id는 serial이라 시퀀스를 손으로 맞춰 줘야 다음 등록이 충돌하지 않는다
lines.push("-- 시퀀스를 현재 최대 id로 맞춘다");
for (const { name } of tables) {
  lines.push(
    `SELECT setval(pg_get_serial_sequence('${name}', 'id'), coalesce((SELECT max(id) FROM ${name}), 1), (SELECT count(*) > 0 FROM ${name}));`,
  );
}
lines.push("");

const [{ bytes }] = await sql`select pg_database_size(current_database()) as bytes`;
const mb = (n) => `${(Number(n) / 1024 / 1024).toFixed(2)} MB`;

const header = [
  "-- CareerLog 데이터 백업",
  `-- 받은 시각: ${seoul.slice(0, 16).replace("T", " ")} (한국 시간)`,
  `-- 행 수: ${Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(", ")}`,
  `-- 사진 바이트: ${withImages ? "포함" : "제외 (--no-images)"} / 체험 계정: ${withDemo ? "포함" : "제외"}`,
  "--",
  "-- 복구 방법: Neon 콘솔의 SQL Editor에 이 파일 내용을 붙여 넣고 실행한다.",
  "-- 스키마는 만들지 않으므로, 빈 DB라면 먼저 pnpm db:migrate로 테이블을 만든다.",
  "-- 기존 행은 지우지 않는다 (같은 id가 있으면 건너뛴다). 통째로 되돌리려면 빈 DB나",
  "-- 새 Neon 브랜치에 적용한 뒤 DATABASE_URL을 그쪽으로 바꾼다.",
  "",
  "BEGIN;",
  "",
].join("\n");

const body = `${header}${lines.join("\n")}\nCOMMIT;\n`;

await mkdir(path.dirname(outPath), { recursive: true });
await writeFile(outPath, body, "utf8");

console.log(`백업 완료: ${outPath}`);
console.log(`  파일 크기: ${mb(Buffer.byteLength(body))}`);
console.log(`  행 수: ${Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(", ")}`);
console.log(`  DB 전체 용량: ${mb(bytes)} (무료 플랜 한도 1 GB)`);
if (!withDemo) console.log("  체험 계정 데이터는 담지 않았습니다 (--include-demo로 포함).");

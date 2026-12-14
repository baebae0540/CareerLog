import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, lt, lte, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { inAccount, ownApplication } from "@/db/scope";
import { applicationImages, applications, events, statusChanges, type ApplicationStatus } from "@/db/schema";
import { addDays, seoulDateTime } from "@/lib/dates";
import { likePattern, REJECTABLE_STATUSES, staleCutoff, type ListFilter } from "@/lib/list-query";
import type { FunnelApp, FunnelChange } from "@/lib/stats";
import type { WeekData } from "@/lib/week";

// 모든 함수는 첫 인자로 계정 id를 받아 그 계정의 데이터만 읽는다 (scope.ts).

/** 회사명 부분 일치 (대소문자 무시). 검색어가 없으면 조건 없음 */
function companyMatches(q?: string) {
  return q ? ilike(applications.company, likePattern(q)) : undefined;
}

/** 오래된 지원: 진행 중·보류이면서 지원일이 기준일 이전(같은 날 포함). 기간이 없으면 조건 없음 */
function staleMatches(today: string, stale?: ListFilter["stale"]) {
  if (!stale) return undefined;
  return and(inArray(applications.status, [...REJECTABLE_STATUSES]), lte(applications.appliedAt, staleCutoff(today, stale)));
}

/** 지원 목록 (상태·검색어·오래된 지원 기간으로 거른다). today는 오래된 지원 기준일 계산용 */
export async function listApplications(accountId: number, { status, q, stale }: ListFilter, today: string) {
  return getDb()
    .select()
    .from(applications)
    .where(
      and(
        ownApplication(accountId),
        status ? eq(applications.status, status) : undefined,
        companyMatches(q),
        staleMatches(today, stale),
      ),
    )
    .orderBy(desc(applications.updatedAt), desc(applications.id));
}

/** 상태별 건수 (필터 탭에 표시, 검색어·오래된 지원 기간이 있으면 그 결과 안에서) */
export async function countByStatus(accountId: number, { q, stale }: Omit<ListFilter, "status">, today: string) {
  const rows = await getDb()
    .select({ status: applications.status, total: count() })
    .from(applications)
    .where(and(ownApplication(accountId), companyMatches(q), staleMatches(today, stale)))
    .groupBy(applications.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.total])) as Partial<
    Record<ApplicationStatus, number>
  >;
}

export async function getApplication(accountId: number, id: number) {
  const [row] = await getDb().select().from(applications).where(ownApplication(accountId, id));
  return row;
}

export async function getStatusHistory(accountId: number, applicationId: number) {
  return getDb()
    .select()
    .from(statusChanges)
    .where(and(eq(statusChanges.applicationId, applicationId), inAccount(accountId, statusChanges.applicationId)))
    // 기록한 순서대로 (변경일을 과거로 고를 수 있어서 변경일 순이면 흐름이 뒤집힐 수 있다)
    .orderBy(asc(statusChanges.changedAt), asc(statusChanges.id));
}

/** 지원 건의 일정 (시각 순) */
export async function getEvents(accountId: number, applicationId: number) {
  return getDb()
    .select()
    .from(events)
    .where(and(eq(events.applicationId, applicationId), inAccount(accountId, events.applicationId)))
    .orderBy(asc(events.startsAt), asc(events.id));
}

/** 주간 화면 재료: start부터 days일 동안(한국 시간)의 일정·상태 변경·신규 지원 */
export async function getWeekData(accountId: number, start: string, days = 7): Promise<WeekData> {
  const end = addDays(start, days - 1);
  const db = getDb();
  const [weekEvents, weekChanges, applied] = await Promise.all([
    db
      .select({
        id: events.id,
        applicationId: events.applicationId,
        company: applications.company,
        kind: events.kind,
        title: events.title,
        startsAt: events.startsAt,
        allDay: events.allDay,
        done: events.done,
      })
      .from(events)
      .innerJoin(applications, eq(events.applicationId, applications.id))
      .where(
        and(
          ownApplication(accountId),
          gte(events.startsAt, seoulDateTime(start)),
          lt(events.startsAt, seoulDateTime(addDays(start, days))),
        ),
      ),
    db
      .select({
        id: statusChanges.id,
        applicationId: statusChanges.applicationId,
        company: applications.company,
        fromStatus: statusChanges.fromStatus,
        toStatus: statusChanges.toStatus,
        changedOn: statusChanges.changedOn,
        changedAt: statusChanges.changedAt,
      })
      .from(statusChanges)
      .innerJoin(applications, eq(statusChanges.applicationId, applications.id))
      .where(and(ownApplication(accountId), gte(statusChanges.changedOn, start), lte(statusChanges.changedOn, end))),
    db
      .select({
        id: applications.id,
        company: applications.company,
        position: applications.position,
        appliedAt: applications.appliedAt,
      })
      .from(applications)
      // 관심(지원 전)은 appliedAt이 null이라 자연히 빠진다
      .where(and(ownApplication(accountId), gte(applications.appliedAt, start), lte(applications.appliedAt, end))),
  ]);
  return {
    events: weekEvents,
    statusChanges: weekChanges,
    applied: applied.filter((a): a is typeof a & { appliedAt: string } => a.appliedAt !== null),
  };
}

/** 통계 화면 재료: 지원일이 from 이후(null이면 전체)인 지원 건과 그 상태 이력, 관심 건수 */
export async function getStatsData(
  accountId: number,
  from: string | null,
): Promise<{ apps: FunnelApp[]; changes: FunnelChange[]; interested: number }> {
  const db = getDb();
  // 관심(지원 전)은 지원일이 null이지만, 혹시 남아 있어도 퍼널에 넣지 않는다
  const target = and(
    ownApplication(accountId),
    isNotNull(applications.appliedAt),
    ne(applications.status, "interested"),
    from ? gte(applications.appliedAt, from) : undefined,
  );
  const [apps, changes, [interested]] = await Promise.all([
    db
      .select({ id: applications.id, status: applications.status, source: applications.source })
      .from(applications)
      .where(target)
      .orderBy(asc(applications.id)), // 경로 이름은 먼저 등록한 표기를 쓴다 (buildSourceStats)
    db
      .select({ applicationId: statusChanges.applicationId, toStatus: statusChanges.toStatus })
      .from(statusChanges)
      .innerJoin(applications, eq(statusChanges.applicationId, applications.id))
      .where(target),
    db
      .select({ total: count() })
      .from(applications)
      .where(and(ownApplication(accountId), eq(applications.status, "interested"))),
  ]);
  return { apps, changes, interested: interested?.total ?? 0 };
}

/** 사진 목록 (바이트는 빼고 정보만, 올린 순서대로) */
export async function listImages(accountId: number, applicationId: number) {
  return getDb()
    .select({
      id: applicationImages.id,
      mime: applicationImages.mime,
      size: applicationImages.size,
      width: applicationImages.width,
      height: applicationImages.height,
      createdAt: applicationImages.createdAt,
    })
    .from(applicationImages)
    .where(and(eq(applicationImages.applicationId, applicationId), inAccount(accountId, applicationImages.applicationId)))
    .orderBy(asc(applicationImages.id));
}

/** 사진 한 장 (바이트 포함) */
export async function getImage(accountId: number, applicationId: number, imageId: number) {
  const [row] = await getDb()
    .select({ mime: applicationImages.mime, data: applicationImages.data })
    .from(applicationImages)
    .where(
      and(
        eq(applicationImages.id, imageId),
        eq(applicationImages.applicationId, applicationId),
        inAccount(accountId, applicationImages.applicationId),
      ),
    );
  return row;
}

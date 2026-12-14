import Link from "next/link";
import { countByStatus, listApplications } from "@/db/queries";
import { ApplicationList } from "@/components/application-list";
import { ListSearch } from "@/components/list-search";
import { cardClass, primaryButtonClass } from "@/components/ui";
import { isBeforeApplying } from "@/lib/application-input";
import { formatYmd, todayInSeoul } from "@/lib/dates";
import { parseStatus, STATUS_LABEL, STATUS_ORDER } from "@/lib/labels";
import { listHref, parseQuery, parseStale, STALE_DAYS, staleCutoff } from "@/lib/list-query";
import { requireLogin } from "@/lib/session";

export default async function ApplicationListPage(props: PageProps<"/">) {
  const { accountId } = await requireLogin();
  const searchParams = await props.searchParams;
  const status = parseStatus(searchParams.status);
  const q = parseQuery(searchParams.q);
  const stale = parseStale(searchParams.stale);
  const today = todayInSeoul();
  const [items, counts] = await Promise.all([
    listApplications(accountId, { status, q, stale }, today),
    countByStatus(accountId, { q, stale }, today),
  ]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">지원 목록</h1>
        <Link href="/applications/new" className={primaryButtonClass}>
          + 새 지원
        </Link>
      </div>

      <ListSearch q={q} status={status} stale={stale} />

      {/* 상태 필터: 건수가 있는 상태만 보여준다 */}
      <nav aria-label="상태 필터" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <FilterLink href={listHref({ q, stale })} active={!status} label="전체" count={total} />
        {STATUS_ORDER.filter((s) => counts[s] || s === status).map((s) => (
          <FilterLink key={s} href={listHref({ status: s, q, stale })} active={status === s} label={STATUS_LABEL[s]} count={counts[s] ?? 0} />
        ))}
      </nav>

      {/* 오래된 지원: 지원일로부터 n일 넘게 지난 진행 중·보류 건. 누른 칩을 다시 누르면 해제 */}
      <div className="-mt-3 flex flex-col gap-2">
        <nav aria-label="오래된 지원 필터" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
          <span className="shrink-0 text-sm text-zinc-500">지원 후</span>
          {STALE_DAYS.map((d) => (
            <FilterLink
              key={d}
              href={listHref({ status, q, stale: stale === d ? undefined : d })}
              active={stale === d}
              label={`${d}일 넘음`}
            />
          ))}
        </nav>
        {stale && (
          <p className="text-sm text-zinc-500">
            지원일이 {formatYmd(staleCutoff(today, stale))} 이전인 진행 중·보류 건입니다. 골라서 한 번에 불합격 처리할 수 있습니다.
          </p>
        )}
      </div>

      {items.length === 0 ? (
        <div className={`${cardClass} px-6 py-16 text-center text-zinc-500`}>
          {stale ? (
            <>
              <p className="mb-4">
                지원한 지 {stale}일 넘은 진행 중·보류 건이 없습니다{status || q ? " (지금 고른 상태·검색 안에서)" : ""}.
              </p>
              <Link href={listHref({ status, q })} className="text-sm font-medium text-blue-600 hover:underline">
                기간 필터 지우기
              </Link>
            </>
          ) : q ? (
            <>
              <p className="mb-4">
                {status && `${STATUS_LABEL[status]} 상태 중 `}‘{q}’와 일치하는 회사가 없습니다.
              </p>
              <Link href={listHref({ status })} className="text-sm font-medium text-blue-600 hover:underline">
                검색 지우기
              </Link>
            </>
          ) : status ? (
            <p>{STATUS_LABEL[status]} 상태인 지원이 없습니다.</p>
          ) : (
            <>
              <p className="mb-4">아직 등록한 지원이 없습니다.</p>
              <Link href="/applications/new" className={primaryButtonClass}>
                첫 지원 등록하기
              </Link>
            </>
          )}
        </div>
      ) : (
        <ApplicationList
          items={items.map((a) => ({
            id: a.id,
            company: a.company,
            position: a.position,
            source: a.source,
            status: a.status,
            appliedLabel: a.appliedAt && !isBeforeApplying(a.status) ? `${formatYmd(a.appliedAt)} 지원` : "지원 전",
          }))}
          selectAllOnStart={Boolean(stale)}
          todayLabel={formatYmd(today)}
        />
      )}
    </section>
  );
}

function FilterLink({ href, active, label, count }: { href: string; active: boolean; label: string; count?: number }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`shrink-0 rounded-full border px-3 py-1 text-sm whitespace-nowrap ${
        active
          ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
          : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
      }`}
    >
      {label} {count !== undefined && <span className="opacity-60">{count}</span>}
    </Link>
  );
}

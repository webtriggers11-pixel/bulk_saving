import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  AdminCommissionReportDto,
  AdminCommissionRow,
  CommissionGroup,
  CommissionTotals,
  Page,
  PageQuery,
} from '@bulk/shared';
import { pageArgs, pageOf } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { DELIVERED_STATUSES } from './commission.rules';

/** How many months the report lists. The totals cover every month. */
const REPORT_MONTHS = 12;

/** Sums as Postgres returns them: COUNT is a bigint, SUM a numeric or bigint, null over no rows. */
interface SumRow {
  jobs: bigint;
  earned: Prisma.Decimal | null;
  settled: bigint | null;
}

/**
 * One row per delivered job, with what it earned. The same sum as `commissionAmount`
 * (commission.rules.ts): `DIV(… + 5000, 10000)` is half-up rounding to a whole rupee, in numeric so
 * it cannot overflow, and done per job, so adding these up always matches the job pages. A job
 * without a rate has a null `earned`.
 *
 * `deliveredAt` is a UTC timestamp without a time zone; IST is UTC+5:30 all year (common/ist.ts).
 */
const DELIVERED_JOBS = Prisma.sql`
  SELECT
    r."vendorId",
    r."societyId",
    r."commissionBps",
    to_char(r."deliveredAt" + INTERVAL '5 hours 30 minutes', 'YYYY-MM') AS "month",
    DIV(COALESCE(r."finalPrice", 0)::numeric * COALESCE(paid."units", 0) * r."commissionBps" + 5000, 10000) AS "earned",
    r."commissionSettled" AS "settled"
  FROM "Round" r
  LEFT JOIN LATERAL (
    SELECT SUM(p."units") AS "units"
    FROM "RoundParticipant" p
    WHERE p."roundId" = r."id" AND p."paymentCollectedAt" IS NOT NULL
  ) paid ON TRUE
  WHERE r."status"::text IN (${Prisma.join([...DELIVERED_STATUSES])}) AND r."vendorId" IS NOT NULL`;

/**
 * What our commission comes to (FEAT-056, ADR-0066): delivered jobs only, summed in Postgres. Jobs
 * without a rate are counted apart and are in no total. Tagged `$queryRaw` in a service (ADR-0005).
 */
@Injectable()
export class CommissionReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Totals, the jobs without a rate, and the newest months. One query, so the totals and the months
   * describe the same moment; it returns a row per month, however many jobs there are.
   */
  async report(): Promise<AdminCommissionReportDto> {
    const rows = await this.prisma.$queryRaw<Array<SumRow & { month: string | null; unrated: bigint }>>`
      SELECT
        job."month",
        COUNT(*) FILTER (WHERE job."commissionBps" IS NOT NULL) AS "jobs",
        COUNT(*) FILTER (WHERE job."commissionBps" IS NULL) AS "unrated",
        SUM(job."earned") AS "earned",
        SUM(job."settled") AS "settled"
      FROM (${DELIVERED_JOBS}) job
      GROUP BY job."month"
      ORDER BY job."month" DESC NULLS LAST`;
    const totals: CommissionTotals = { jobs: 0, earned: 0, settled: 0, outstanding: 0 };
    let jobsWithoutRate = 0;
    const byMonth: AdminCommissionReportDto['byMonth'] = [];
    for (const row of rows) {
      const sums = toTotals(row);
      totals.jobs += sums.jobs;
      totals.earned += sums.earned;
      totals.settled += sums.settled;
      totals.outstanding += sums.outstanding;
      jobsWithoutRate += Number(row.unrated);
      if (row.month !== null && sums.jobs > 0) byMonth.push({ month: row.month, ...sums });
    }
    return { totals, jobsWithoutRate, byMonth: byMonth.slice(0, REPORT_MONTHS) };
  }

  /**
   * The same sums per vendor or per society, a page at a time by name (ADR-0035). Pages those that
   * have a delivered job with a rate, then sums this page's jobs only.
   */
  async byGroup(group: CommissionGroup, query: PageQuery): Promise<Page<AdminCommissionRow>> {
    const where = {
      rounds: { some: { status: { in: [...DELIVERED_STATUSES] }, vendorId: { not: null }, commissionBps: { not: null } } },
    } satisfies Prisma.VendorWhereInput & Prisma.SocietyWhereInput;
    const find = {
      where,
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' as const }, { id: 'asc' as const }],
      ...pageArgs(query),
    };
    const [owners, total] =
      group === 'vendor'
        ? await Promise.all([this.prisma.vendor.findMany(find), this.prisma.vendor.count({ where })])
        : await Promise.all([this.prisma.society.findMany(find), this.prisma.society.count({ where })]);
    const sums = await this.sumsFor(group, owners.map((owner) => owner.id));
    return pageOf(owners, query, total, (owner) => ({ ...owner, ...(sums.get(owner.id) ?? toTotals()) }));
  }

  private async sumsFor(group: CommissionGroup, ids: string[]): Promise<Map<string, CommissionTotals>> {
    if (ids.length === 0) return new Map();
    const owner = group === 'vendor' ? Prisma.sql`job."vendorId"` : Prisma.sql`job."societyId"`;
    const rows = await this.prisma.$queryRaw<Array<SumRow & { id: string }>>`
      SELECT
        ${owner} AS "id",
        COUNT(*) AS "jobs",
        SUM(job."earned") AS "earned",
        SUM(job."settled") AS "settled"
      FROM (${DELIVERED_JOBS}) job
      WHERE job."commissionBps" IS NOT NULL AND ${owner} IN (${Prisma.join(ids)})
      GROUP BY ${owner}`;
    return new Map(rows.map((row) => [row.id, toTotals(row)]));
  }
}

function toTotals(row?: SumRow): CommissionTotals {
  const earned = Number(row?.earned ?? 0);
  const settled = Number(row?.settled ?? 0);
  return { jobs: Number(row?.jobs ?? 0), earned, settled, outstanding: earned - settled };
}

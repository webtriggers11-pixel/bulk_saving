import { Injectable } from '@nestjs/common';
import { Prisma, RoundStatus } from '@prisma/client';
import type { AdminDueService, DueServiceDto, Page, PageQuery } from '@bulk/shared';
import { Clock } from '../../common/clock';
import { istDateLabel, istDay } from '../../common/ist';
import { pageLimit } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogService } from './catalog.service';

type Db = Prisma.TransactionClient;

/** One resident's service that is due, or was due before `today`. */
export interface DueRow {
  residentId: string;
  societyId: string;
  serviceId: string;
  serviceName: string;
  doneAt: Date;
  /** IST date, `YYYY-MM-DD`. */
  dueOn: string;
}

/**
 * "Your service is due" (FEAT-054, ADR-0064). Last done = the later of the resident's newest
 * delivered round of the service in the society they live in now, and their own "Already done".
 * Due = that IST date plus the service's `repeatMonths`; Postgres clamps to the end of a short
 * month (31 Aug + 6 = 28 Feb). Home, the 10:00 message and the admin counts all ask this one
 * query, so they cannot disagree about who is due.
 *
 * Nobody is due for a service they are already in an unfinished round of.
 */
@Injectable()
export class ServiceDueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly clock: Clock,
  ) {}

  /** The caller's own due services, longest due first. */
  async listFor(residentId: string, societyId: string): Promise<DueServiceDto[]> {
    const now = this.clock.now();
    const rows = await dueRows(this.prisma, istDateLabel(istDay(now)), { societyId, residentId });
    if (rows.length === 0) return [];
    const serviceIds = rows.map((row) => row.serviceId);
    const [services, asks, open] = await Promise.all([
      this.prisma.service.findMany({
        where: { id: { in: serviceIds } },
        select: { id: true, name: true, slug: true, category: true, unitLabel: true, unitLabelPlural: true, unitDescription: true, repeatMonths: true },
      }),
      this.prisma.serviceAsk.findMany({ where: { residentId, serviceId: { in: serviceIds } }, select: { serviceId: true } }),
      this.prisma.round.findMany({
        where: { societyId, serviceId: { in: serviceIds }, status: RoundStatus.OPEN, deadline: { gt: now } },
        select: { id: true, serviceId: true },
      }),
    ]);
    const serviceById = new Map(services.map((service) => [service.id, service]));
    const asked = new Set(asks.map((ask) => ask.serviceId));
    const openRound = new Map(open.map((round) => [round.serviceId, round.id]));
    return rows.flatMap((row) => {
      const found = serviceById.get(row.serviceId);
      // Switched off, or no longer repeating, between the two reads.
      if (!found || found.repeatMonths === null) return [];
      const { repeatMonths, ...service } = found;
      return [
        {
          service,
          repeatMonths,
          lastDoneAt: row.doneAt.toISOString(),
          dueOn: row.dueOn,
          askedByMe: asked.has(row.serviceId),
          openRoundId: openRound.get(row.serviceId) ?? null,
        },
      ];
    });
  }

  /**
   * "Already done": the resident had it done some other way, today. Takes back their ask too, or
   * they would be put in the next group buy for it (FEAT-050). Answers with what is still due.
   */
  async markDone(residentId: string, societyId: string, serviceId: string): Promise<DueServiceDto[]> {
    await this.catalog.assertOffered(societyId, serviceId);
    const doneAt = this.clock.now();
    await this.prisma.$transaction([
      this.prisma.serviceDone.upsert({
        where: { residentId_serviceId: { residentId, serviceId } },
        create: { residentId, societyId, serviceId, doneAt },
        update: { societyId, doneAt },
      }),
      this.prisma.serviceAsk.deleteMany({ where: { residentId, serviceId } }),
    ]);
    return this.listFor(residentId, societyId);
  }

  /** Who in this society may be told, among those due between the two IST dates. Longest due first. */
  toTell(db: Db, societyId: string, from: string, today: string): Promise<DueRow[]> {
    return dueRows(db, today, {
      societyId,
      only: Prisma.sql`
        AND due."on" >= ${from}::date
        AND who."active" AND who."role" = 'RESIDENT' AND who."roundReminders"
        AND NOT EXISTS (SELECT 1 FROM "ServiceAsk" a WHERE a."residentId" = last."residentId" AND a."serviceId" = last."serviceId")`,
    });
  }

  /**
   * How many residents are due, per society and service, most first (AC9). A pair with a group buy
   * open is left out, because the admin has nothing to open there. The groups are few (societies ×
   * services that repeat), so they are ranked whole and only the page's names are read.
   */
  async countsForAdmin(query: PageQuery): Promise<Page<AdminDueService>> {
    const today = istDateLabel(istDay(this.clock.now()));
    const groups = await this.prisma.$queryRaw<Array<{ societyId: string; serviceId: string; residents: bigint }>>`
      SELECT last."societyId", last."serviceId", COUNT(*) AS residents
      ${dueFrom(today, {
        only: Prisma.sql`
          AND who."active" AND who."role" = 'RESIDENT'
          AND EXISTS (SELECT 1 FROM "Society" soc WHERE soc."id" = last."societyId" AND soc."active")
          AND NOT EXISTS (
            SELECT 1 FROM "Round" running
            WHERE running."societyId" = last."societyId" AND running."serviceId" = last."serviceId" AND running."status" = 'OPEN'
          )`,
      })}
      GROUP BY last."societyId", last."serviceId"
      ORDER BY residents DESC, last."societyId", last."serviceId"`;

    const keyOf = (group: { societyId: string; serviceId: string }) => `${group.societyId}.${group.serviceId}`;
    const after = query.cursor ? groups.findIndex((group) => keyOf(group) === query.cursor) : -1;
    // A cursor whose pair is no longer due ends the list; the next refresh starts it again.
    const start = query.cursor && after === -1 ? groups.length : after + 1;
    const slice = groups.slice(start, start + pageLimit(query));
    const [societies, services] = await Promise.all([
      this.prisma.society.findMany({ where: { id: { in: slice.map((g) => g.societyId) } }, select: { id: true, name: true } }),
      this.prisma.service.findMany({ where: { id: { in: slice.map((g) => g.serviceId) } }, select: { id: true, name: true, slug: true } }),
    ]);
    const societyById = new Map(societies.map((society) => [society.id, society]));
    const serviceById = new Map(services.map((service) => [service.id, service]));
    return {
      items: slice.flatMap((group) => {
        const society = societyById.get(group.societyId);
        const service = serviceById.get(group.serviceId);
        return society && service ? [{ society, service, dueCount: Number(group.residents) }] : [];
      }),
      nextCursor: start + slice.length < groups.length ? keyOf(slice[slice.length - 1]) : null,
      total: groups.length,
    };
  }
}

interface DueScope {
  societyId?: string;
  residentId?: string;
  /** More conditions, starting with AND, on `last`, `who`, `s` and `due`. */
  only?: Prisma.Sql;
}

function dueRows(db: Db, today: string, scope: DueScope): Promise<DueRow[]> {
  return db.$queryRaw<DueRow[]>`
    SELECT last."residentId", last."societyId", last."serviceId", s."name" AS "serviceName", last."doneAt",
           to_char(due."on", 'YYYY-MM-DD') AS "dueOn"
    ${dueFrom(today, scope)}
    ORDER BY due."on", s."name", last."serviceId", last."residentId"`;
}

/** The FROM and WHERE every question above shares. Timestamps are UTC, hence the 330 minutes to IST. */
function dueFrom(today: string, { societyId, residentId, only = Prisma.empty }: DueScope): Prisma.Sql {
  const inScope = (society: Prisma.Sql, resident: Prisma.Sql) => Prisma.sql`
    ${societyId === undefined ? Prisma.empty : Prisma.sql`AND ${society} = ${societyId}`}
    ${residentId === undefined ? Prisma.empty : Prisma.sql`AND ${resident} = ${residentId}`}`;
  return Prisma.sql`
    FROM (
      SELECT done."residentId", done."societyId", done."serviceId", MAX(done."at") AS "doneAt"
      FROM (
        SELECT p."residentId", r."societyId", r."serviceId", r."deliveredAt" AS "at"
        FROM "Round" r
        JOIN "RoundParticipant" p ON p."roundId" = r."id"
        WHERE r."status" IN ('DELIVERED', 'RATED') AND r."deliveredAt" IS NOT NULL
        ${inScope(Prisma.sql`r."societyId"`, Prisma.sql`p."residentId"`)}
        UNION ALL
        SELECT d."residentId", d."societyId", d."serviceId", d."doneAt" AS "at"
        FROM "ServiceDone" d
        WHERE TRUE ${inScope(Prisma.sql`d."societyId"`, Prisma.sql`d."residentId"`)}
      ) done
      GROUP BY done."residentId", done."societyId", done."serviceId"
    ) last
    JOIN "Resident" who ON who."id" = last."residentId" AND who."societyId" = last."societyId"
    JOIN "Service" s ON s."id" = last."serviceId" AND s."active" AND s."repeatMonths" IS NOT NULL
    JOIN "ServiceOffering" o ON o."societyId" = last."societyId" AND o."serviceId" = last."serviceId" AND o."enabled"
    CROSS JOIN LATERAL (
      SELECT ((last."doneAt" + interval '330 minutes')::date + make_interval(months => s."repeatMonths"))::date AS "on"
    ) due
    WHERE due."on" <= ${today}::date
      AND NOT EXISTS (
        SELECT 1
        FROM "RoundParticipant" p2
        JOIN "Round" r2 ON r2."id" = p2."roundId"
        WHERE p2."residentId" = last."residentId" AND r2."societyId" = last."societyId" AND r2."serviceId" = last."serviceId"
          AND r2."status" IN ('OPEN', 'CLOSED_MET', 'ASSIGNED')
      )
      ${only}`;
}

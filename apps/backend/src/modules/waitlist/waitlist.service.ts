import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, WaitlistEntry } from '@prisma/client';
import type {
  AdminWaitlistEntryDto,
  AdminWaitlistQuery,
  AdminWaitlistSociety,
  AdminWaitlistSummaryDto,
  JoinWaitlistBody,
  Page,
  PageQuery,
} from '@bulk/shared';
import { ErrorCode } from '../../common/error-codes';
import { containsInsensitive, searchTerm } from '../../common/list-filters';
import { pageArgs, pageLimit, pageOf } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { reserveBudget } from '../../redis/budget';
import { RedisService } from '../../redis/redis.service';
import { ipBucket } from '../auth/otp.service';
import { serviceNameFromSlug, societyKeyOf } from './waitlist.rules';

/**
 * Sign-ups one client address may send per window (ADR-0067). A whole society can share one
 * wifi, so this is far above what one person needs.
 */
export const WAITLIST_MAX_PER_WINDOW = 30;
export const WAITLIST_WINDOW_SECONDS = 60 * 60;

/** The most rows either summary list returns. `from` is typed into a link by anyone. */
const SUMMARY_ROWS = 25;

/** People waiting for us to start in their society (FEAT-057, ADR-0067). */
@Injectable()
export class WaitlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  static budgetKey(clientIp: string | undefined): string {
    return `waitlist:join:${ipBucket(clientIp)}`;
  }

  /**
   * Put someone on the list, or update them: one row per phone and society, so a second tap or a
   * later change of mind never counts a person twice. The first `source` stays: it says which
   * post brought them. False when this client address has used its budget.
   */
  async join(body: JoinWaitlistBody, clientIp: string | undefined): Promise<boolean> {
    if (!(await reserveBudget(this.redis, WaitlistService.budgetKey(clientIp), WAITLIST_MAX_PER_WINDOW, WAITLIST_WINDOW_SECONDS))) {
      return false;
    }
    const societyKey = societyKeyOf(body.society, body.city);
    const latest = {
      name: body.name,
      societyName: body.society,
      city: body.city,
      services: [...new Set(body.services ?? [])],
      committee: body.committee ?? false,
      consentAt: new Date(),
    };
    await this.prisma.waitlistEntry.upsert({
      where: { phone_societyKey: { phone: body.phone, societyKey } },
      create: { phone: body.phone, societyKey, source: body.from ?? null, ...latest },
      update: latest,
    });
    return true;
  }

  /** Newest first. `q` matches name, society, city or the digits of the number. */
  async list(query: AdminWaitlistQuery): Promise<Page<AdminWaitlistEntryDto>> {
    const q = searchTerm(query.q);
    const digits = q?.replace(/\D/g, '') ?? '';
    const where: Prisma.WaitlistEntryWhereInput = {
      ...(query.society ? { societyKey: query.society } : {}),
      ...(q
        ? {
            OR: [
              { name: containsInsensitive(q) },
              { societyName: containsInsensitive(q) },
              { city: containsInsensitive(q) },
              ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.waitlistEntry.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.waitlistEntry.count({ where }),
    ]);
    const names = await this.serviceNames(rows.flatMap((row) => row.services));
    return pageOf(rows, query, total, (row) => toEntry(row, names));
  }

  /** Societies by people waiting, most first; the cursor is a society's key (as in FEAT-054's counts). */
  async societies(query: PageQuery): Promise<Page<AdminWaitlistSociety>> {
    const groups = await this.prisma.$queryRaw<Array<{ key: string; people: bigint; committee: bigint }>>`
      SELECT "societyKey" AS "key", COUNT(*) AS "people", COUNT(*) FILTER (WHERE "committee") AS "committee"
      FROM "WaitlistEntry"
      GROUP BY "societyKey"
      ORDER BY "people" DESC, "societyKey"`;
    const after = query.cursor ? groups.findIndex((group) => group.key === query.cursor) : -1;
    // A cursor whose society has left the list ends it; the next refresh starts it again.
    const start = query.cursor && after === -1 ? groups.length : after + 1;
    const slice = groups.slice(start, start + pageLimit(query));
    // Each society under the name written last.
    const names = await this.prisma.waitlistEntry.findMany({
      where: { societyKey: { in: slice.map((group) => group.key) } },
      distinct: ['societyKey'],
      orderBy: [{ societyKey: 'asc' }, { updatedAt: 'desc' }, { id: 'desc' }],
      select: { societyKey: true, societyName: true, city: true },
    });
    const byKey = new Map(names.map((row) => [row.societyKey, row]));
    return {
      items: slice.flatMap((group) => {
        const row = byKey.get(group.key);
        // Removed between the two reads.
        return row ? [{ key: group.key, name: row.societyName, city: row.city, people: Number(group.people), committee: Number(group.committee) }] : [];
      }),
      nextCursor: start + slice.length < groups.length ? slice[slice.length - 1].key : null,
      total: groups.length,
    };
  }

  async summary(): Promise<AdminWaitlistSummaryDto> {
    const [totals, services, sources] = await Promise.all([
      this.prisma.$queryRaw<Array<{ people: bigint; societies: bigint; committee: bigint }>>`
        SELECT COUNT(*) AS "people", COUNT(DISTINCT "societyKey") AS "societies", COUNT(*) FILTER (WHERE "committee") AS "committee"
        FROM "WaitlistEntry"`,
      this.prisma.$queryRaw<Array<{ slug: string; people: bigint }>>`
        SELECT wanted."slug", COUNT(*) AS "people"
        FROM "WaitlistEntry" entry, UNNEST(entry."services") AS wanted("slug")
        GROUP BY wanted."slug"
        ORDER BY "people" DESC, wanted."slug"
        LIMIT ${SUMMARY_ROWS}`,
      this.prisma.$queryRaw<Array<{ from: string | null; people: bigint }>>`
        SELECT "source" AS "from", COUNT(*) AS "people"
        FROM "WaitlistEntry"
        GROUP BY "source"
        ORDER BY "people" DESC, "source" NULLS LAST
        LIMIT ${SUMMARY_ROWS}`,
    ]);
    const names = await this.serviceNames(services.map((row) => row.slug));
    const [total] = totals;
    return {
      people: Number(total?.people ?? 0),
      societies: Number(total?.societies ?? 0),
      committee: Number(total?.committee ?? 0),
      services: services.map((row) => ({ slug: row.slug, name: nameOf(row.slug, names), people: Number(row.people) })),
      sources: sources.map((row) => ({ from: row.from, people: Number(row.people) })),
    };
  }

  /** Take one person off the list for good: nothing about them is kept. */
  async remove(id: string): Promise<{ deleted: true }> {
    const { count } = await this.prisma.waitlistEntry.deleteMany({ where: { id } });
    if (count === 0) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'They are no longer on the waitlist.' });
    }
    return { deleted: true };
  }

  private async serviceNames(slugs: string[]): Promise<Map<string, string>> {
    if (slugs.length === 0) return new Map();
    const rows = await this.prisma.service.findMany({ where: { slug: { in: [...new Set(slugs)] } }, select: { slug: true, name: true } });
    return new Map(rows.map((row) => [row.slug, row.name]));
  }
}

const nameOf = (slug: string, names: Map<string, string>): string => names.get(slug) ?? serviceNameFromSlug(slug);

function toEntry(row: WaitlistEntry, names: Map<string, string>): AdminWaitlistEntryDto {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    society: row.societyName,
    city: row.city,
    services: row.services.map((slug) => nameOf(slug, names)),
    committee: row.committee,
    from: row.source,
    joinedAt: row.createdAt.toISOString(),
  };
}

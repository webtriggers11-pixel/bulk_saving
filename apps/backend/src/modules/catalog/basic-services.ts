import type { Prisma } from '@prisma/client';

/**
 * Basic services (FEAT-051, ADR-0061): a service every society gets. The two writes that keep
 * that true live here, so the catalog and the societies modules cannot drift apart: switching
 * a service to basic offers it in every society, and a new society starts with every basic one.
 *
 * Both run inside the caller's transaction and take the same lock FIRST, so a society created
 * at the same moment as a switch is seen by one of the two. Without it each transaction reads
 * before the other commits, and that society misses the service for good.
 */

/** Waiting for the lock counts against Prisma's 5s default, so allow more (as ROUND_TX_OPTIONS does). */
export const BASIC_TX_OPTIONS = { maxWait: 5_000, timeout: 30_000 } as const;

/** Held until the transaction ends. `$executeRaw`, because the function returns void. */
export async function lockBasicServices(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('basic-services'))`;
}

/**
 * Run `write` (which marks a service basic), then offer that service in every society that has
 * NO row for it. A row that exists, on or off, is an admin's choice and is not touched.
 */
export async function makeBasic<T extends { id: string }>(
  tx: Prisma.TransactionClient,
  write: () => Promise<T>,
): Promise<T> {
  await lockBasicServices(tx);
  const service = await write();
  // KEY SHARE keeps each society from being deleted before its row is inserted, and skips one
  // whose delete commits first. A plain read would fail the insert's foreign key: a 500.
  const missing = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT s."id" FROM "Society" s
    WHERE NOT EXISTS (
      SELECT 1 FROM "ServiceOffering" o WHERE o."societyId" = s."id" AND o."serviceId" = ${service.id}
    )
    ORDER BY s."id"
    FOR KEY SHARE OF s`;
  if (missing.length > 0) {
    await tx.serviceOffering.createMany({
      data: missing.map((society) => ({ societyId: society.id, serviceId: service.id, enabled: true })),
      // An admin saving an offering takes no lock: if their row lands first, it wins.
      skipDuplicates: true,
    });
  }
  return service;
}

/**
 * Run `write` (which creates a society), then offer it every basic service. Inactive ones too:
 * residents do not see those, and leaving them out would mean a service activated again later
 * is missing from every society created meanwhile.
 */
export async function startWithBasics<T extends { id: string }>(
  tx: Prisma.TransactionClient,
  write: () => Promise<T>,
): Promise<T> {
  await lockBasicServices(tx);
  const society = await write();
  const basics = await tx.service.findMany({ where: { basic: true }, select: { id: true } });
  if (basics.length > 0) {
    await tx.serviceOffering.createMany({
      data: basics.map((service) => ({ societyId: society.id, serviceId: service.id, enabled: true })),
    });
  }
  return society;
}

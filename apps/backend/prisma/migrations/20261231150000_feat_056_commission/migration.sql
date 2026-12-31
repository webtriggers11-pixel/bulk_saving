-- FEAT-056 (ADR-0066): what each job earns. Additive only.
ALTER TABLE "Vendor" ADD COLUMN "commissionBps" INTEGER;
ALTER TABLE "Round" ADD COLUMN "commissionBps" INTEGER,
ADD COLUMN "commissionSettled" INTEGER,
ADD COLUMN "commissionSettledAt" TIMESTAMP(3);

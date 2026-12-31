-- FEAT-054 (ADR-0064): "your service is due". Additive only.
ALTER TYPE "NotificationType" ADD VALUE 'SERVICE_DUE';

ALTER TABLE "Service" ADD COLUMN "repeatMonths" INTEGER;

CREATE TABLE "ServiceDone" (
    "id" TEXT NOT NULL,
    "residentId" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceDone_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ServiceDone_residentId_serviceId_key" ON "ServiceDone"("residentId", "serviceId");
CREATE INDEX "ServiceDone_societyId_serviceId_idx" ON "ServiceDone"("societyId", "serviceId");
ALTER TABLE "ServiceDone" ADD CONSTRAINT "ServiceDone_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceDone" ADD CONSTRAINT "ServiceDone_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

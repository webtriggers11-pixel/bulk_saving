-- FEAT-057 (ADR-0067): people waiting for us to start in their society. Additive: one new table.
CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "societyName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "societyKey" TEXT NOT NULL,
    "services" TEXT[],
    "committee" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WaitlistEntry_phone_societyKey_key" ON "WaitlistEntry"("phone", "societyKey");
CREATE INDEX "WaitlistEntry_societyKey_idx" ON "WaitlistEntry"("societyKey");
CREATE INDEX "WaitlistEntry_createdAt_id_idx" ON "WaitlistEntry"("createdAt", "id");

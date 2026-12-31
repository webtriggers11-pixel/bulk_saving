-- FEAT-051 (ADR-0061): a basic service is offered in every society. Additive only.
ALTER TABLE "Service" ADD COLUMN "basic" BOOLEAN NOT NULL DEFAULT false;

-- FEAT-052 (ADR-0062): announcements and reminders to a whole society, a switch to stop them,
-- and a read mark for the in-app list. Additive only.
ALTER TYPE "NotificationType" ADD VALUE 'ROUND_OPENED';
ALTER TYPE "NotificationType" ADD VALUE 'ROUND_REMINDER';

ALTER TABLE "Resident" ADD COLUMN "roundReminders" BOOLEAN NOT NULL DEFAULT true;

-- The default marks the messages that already exist as read, so nobody opens the new list to a
-- pile of old "unread" ones. Dropped straight away: new messages start unread.
ALTER TABLE "Notification" ADD COLUMN "readAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Notification" ALTER COLUMN "readAt" DROP DEFAULT;

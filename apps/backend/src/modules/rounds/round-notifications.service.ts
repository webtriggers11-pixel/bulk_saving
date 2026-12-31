import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, type Prisma, Role } from '@prisma/client';
import {
  type RoundForMessage,
  type TemplateInput,
  renderNotification,
} from '../notifications/notification-templates';
import {
  type StagedNotification,
  NotificationsService,
} from '../notifications/notifications.service';
import { type ReminderSlot, reminderKey } from './reminder-slot.rules';
import { computePricing } from './rounds.pricing';

type Tx = Prisma.TransactionClient;

/** The lifecycle events that fan out to every participant of a round. */
export type RoundFanoutType =
  | typeof NotificationType.ROUND_CLOSING_SOON
  | typeof NotificationType.ROUND_CLOSED_MET
  | typeof NotificationType.ROUND_CLOSED_EXPIRED
  | typeof NotificationType.ROUND_ASSIGNED
  | typeof NotificationType.ROUND_DELIVERED
  | typeof NotificationType.ROUND_CANCELLED
  | typeof NotificationType.ROUND_REOPENED;

/** What a round must carry to be named in a message. */
export interface NamedRound {
  id: string;
  deadline: Date;
  service: { name: string; unitLabel: string; unitLabelPlural: string };
}

/** What an opened (or reopened) round must carry to seat the residents who asked and tell the society. */
export interface AskedRound extends NamedRound {
  societyId: string;
  serviceId: string;
  reopenCount: number;
}

/**
 * FEAT-039 (ADR-0048 §4): lifecycle dedupe keys carry the reopen cycle once a round has been
 * reopened, so a re-cancel or a second "closing soon" in a later cycle is delivered, not
 * swallowed. Cycle 0 keeps the original key shape, so existing rows stay valid.
 */
export function cycleKey(base: string, reopenCount: number): string {
  return reopenCount > 0 ? `${base}:c${reopenCount}` : base;
}

/**
 * Turns a round change into outbox rows (FEAT-006, ADR-0013).
 *
 * Lives in the rounds domain on purpose: all knowledge of rounds, tiers, pricing
 * and vendors stays here, while `NotificationsService` stays a generic outbox.
 * Every method takes the CALLER'S transaction client, so the rows commit — or
 * roll back — with the state change that caused them. Nothing here mutates round
 * state; `RoundsService.transition()` remains the only status-writing path.
 */
@Injectable()
export class RoundNotificationsService {
  private readonly logger = new Logger(RoundNotificationsService.name);

  constructor(private readonly notifications: NotificationsService) {}

  /**
   * One join confirmation for the resident who just joined. The dedupe key is
   * the PARTICIPANT id, not the resident id: leaving deletes that row, so a
   * rejoin is a genuinely new pledge and legitimately gets a new confirmation,
   * while a retried or duplicated join of the same pledge does not.
   * Changing an existing pledge sends nothing (spec: no message for updates).
   */
  async stageJoined(tx: Tx, roundId: string, residentId: string): Promise<string[]> {
    const round = await this.loadRound(tx, roundId);
    if (!round) {
      return [];
    }
    const participant = round.participants.find((p) => p.residentId === residentId);
    if (!participant) {
      return [];
    }
    const { currentPrice } = this.pricing(round);
    const body = renderNotification({
      type: NotificationType.ROUND_JOINED,
      round: this.forMessage(round),
      units: participant.units,
      currentPrice,
    });
    return this.notifications.stage(tx, [
      {
        residentId,
        roundId,
        type: NotificationType.ROUND_JOINED,
        dedupeKey: `${NotificationType.ROUND_JOINED}:${participant.id}`,
        body,
      },
    ]);
  }

  /**
   * FEAT-022, FEAT-050 (ADR-0033, ADR-0060): the round these residents ASKED for has opened and
   * `RoundsService.seatAskers` has just put them in it. One message says both; there is no
   * separate join confirmation. The dedupe key (round × resident × reopen cycle) makes a re-run
   * harmless.
   */
  async stageAskOpened(tx: Tx, round: AskedRound, residentIds: string[], units: number): Promise<string[]> {
    if (residentIds.length === 0) return [];
    const body = renderNotification({ type: NotificationType.SERVICE_ASK_OPENED, round: this.forMessage(round), units });
    return this.notifications.stage(
      tx,
      residentIds.map((residentId) => ({
        residentId,
        roundId: round.id,
        type: NotificationType.SERVICE_ASK_OPENED,
        dedupeKey: cycleKey(`${NotificationType.SERVICE_ASK_OPENED}:${round.id}:${residentId}`, round.reopenCount),
        body,
      })),
    );
  }

  /**
   * FEAT-052 (ADR-0062): tell the rest of the society that a group buy is open. Call AFTER
   * `RoundsService.seatAskers`, in the same transaction: whoever is in the round by then (askers,
   * and on a reopen the standing pledges) has a message of their own and is left out here.
   */
  async stageOpened(tx: Tx, round: AskedRound): Promise<string[]> {
    const residents = await tx.resident.findMany({
      where: {
        societyId: round.societyId,
        active: true,
        role: Role.RESIDENT,
        roundParticipations: { none: { roundId: round.id } },
      },
      select: { id: true },
    });
    if (residents.length === 0) return [];
    const cheapest = await tx.roundTier.aggregate({ where: { roundId: round.id }, _min: { price: true } });
    const body = renderNotification({
      type: NotificationType.ROUND_OPENED,
      round: this.forMessage(round),
      bestPrice: cheapest._min.price,
    });
    return this.notifications.stage(
      tx,
      residents.map(({ id }) => ({
        residentId: id,
        roundId: round.id,
        type: NotificationType.ROUND_OPENED,
        dedupeKey: cycleKey(`${NotificationType.ROUND_OPENED}:${round.id}:${id}`, round.reopenCount),
        body,
      })),
    );
  }

  /**
   * FEAT-052 (ADR-0062): one reminder per resident for this slot, naming every round in their
   * plan. Linked to the round when there is exactly one, so a tap can open it. `createdAt` is the
   * run's own time, which is what "reminded today or yesterday" is read back from.
   */
  async stageReminders(
    tx: Tx,
    slot: ReminderSlot,
    now: Date,
    plan: Array<{ residentId: string; rounds: [NamedRound, ...NamedRound[]] }>,
  ): Promise<string[]> {
    return this.notifications.stage(
      tx,
      plan.map(({ residentId, rounds: [first, ...rest] }) => ({
        residentId,
        roundId: rest.length === 0 ? first.id : null,
        type: NotificationType.ROUND_REMINDER,
        dedupeKey: reminderKey(slot, residentId),
        body: renderNotification({
          type: NotificationType.ROUND_REMINDER,
          rounds: [this.forMessage(first), ...rest.map((round) => this.forMessage(round))],
        }),
        createdAt: now,
      })),
    );
  }

  /**
   * One row per current participant for a round-wide event. A round with no
   * participants stages nothing. Re-staging the same event is a no-op thanks to
   * the unique dedupe key, which is what makes an idempotent re-close safe.
   */
  async stageForParticipants(tx: Tx, roundId: string, type: RoundFanoutType): Promise<string[]> {
    const round = await this.loadRound(tx, roundId);
    if (!round || round.participants.length === 0) {
      return [];
    }
    const { currentPrice, target, nextTier } = this.pricing(round);
    const forMessage = this.forMessage(round);

    if (type === NotificationType.ROUND_ASSIGNED && (!round.vendor || round.finalPrice === null)) {
      // Defensive: assign writes vendor + price in the same update as the status,
      // so this should be unreachable. Skip rather than render a broken message.
      this.logger.warn(`Round ${roundId} is ASSIGNED without a vendor/price; no message staged`);
      return [];
    }

    const rows: StagedNotification[] = round.participants.map((participant) => {
      const input = this.templateInput(type, {
        round: forMessage,
        units: participant.units,
        unitsCount: round.unitsCount,
        currentPrice,
        target,
        nextTier,
        vendorName: round.vendor?.name ?? '',
        finalPrice: round.finalPrice ?? 0,
      });
      return {
        residentId: participant.residentId,
        roundId,
        type,
        dedupeKey: cycleKey(`${type}:${roundId}:${participant.residentId}`, round.reopenCount),
        body: renderNotification(input),
      };
    });
    return this.notifications.stage(tx, rows);
  }

  /**
   * FEAT-052: a round is being reopened, so whatever still waits to go out about it is out of date:
   * "is open" and "you're in" with the old deadline, or "cancelled". Call BEFORE staging the new
   * messages. Reopening the same night then tells each person once, not twice (V2 P2).
   */
  async withdrawOutdated(tx: Tx, roundId: string): Promise<void> {
    await this.notifications.withdrawPending(tx, roundId, 'the round was reopened');
  }

  /** Hand staged ids to the queue. Separate from staging: only ever called AFTER commit. */
  async dispatch(ids: string[]): Promise<void> {
    await this.notifications.dispatch(ids);
  }

  /** Build the per-type template input from one loaded round + one participant. */
  private templateInput(
    type: RoundFanoutType,
    ctx: {
      round: RoundForMessage;
      units: number;
      unitsCount: number;
      currentPrice: number | null;
      target: number | null;
      nextTier: { threshold: number; price: number } | null;
      vendorName: string;
      finalPrice: number;
    },
  ): TemplateInput {
    switch (type) {
      case NotificationType.ROUND_CLOSING_SOON:
        return {
          type,
          round: ctx.round,
          units: ctx.units,
          unitsCount: ctx.unitsCount,
          target: ctx.target,
          currentPrice: ctx.currentPrice,
          nextTier: ctx.nextTier,
        };
      case NotificationType.ROUND_CLOSED_MET:
        return { type, round: ctx.round, units: ctx.units, currentPrice: ctx.currentPrice };
      case NotificationType.ROUND_CLOSED_EXPIRED:
        return { type, round: ctx.round };
      case NotificationType.ROUND_ASSIGNED:
        return {
          type,
          round: ctx.round,
          vendorName: ctx.vendorName,
          finalPrice: ctx.finalPrice,
          units: ctx.units,
        };
      case NotificationType.ROUND_DELIVERED:
        return { type, round: ctx.round };
      case NotificationType.ROUND_CANCELLED:
        return { type, round: ctx.round };
      case NotificationType.ROUND_REOPENED:
        return { type, round: ctx.round, units: ctx.units };
    }
  }

  /** Load everything a message may mention, inside the caller's transaction. */
  private loadRound(tx: Tx, roundId: string) {
    return tx.round.findUnique({
      where: { id: roundId },
      include: {
        service: true,
        tiers: { orderBy: { threshold: 'asc' } },
        participants: true,
        vendor: true,
      },
    });
  }

  /**
   * The price a message may quote, the target that unlocks one, and the next
   * tier (so a message only asks for more neighbours when a better price is
   * actually still available — V2 P2-4).
   *
   * `currentPrice` is null until the lowest threshold is actually met: below it
   * `computePricing` returns the lowest tier's price as a not-yet-unlocked
   * *starting* price (ADR-0010), and quoting that in an SMS would read as a
   * promise. A round with no tiers (defensive — rounds are created with at least
   * one) yields nulls rather than crashing a send.
   */
  private pricing(round: { unitsCount: number; tiers: Array<{ threshold: number; price: number }> }): {
    currentPrice: number | null;
    target: number | null;
    nextTier: { threshold: number; price: number } | null;
  } {
    const tiers = round.tiers.map((t) => ({ threshold: t.threshold, price: t.price }));
    const lowest = tiers.reduce<{ threshold: number; price: number } | null>(
      (min, t) => (min === null || t.threshold < min.threshold ? t : min),
      null,
    );
    if (!lowest) {
      return { currentPrice: null, target: null, nextTier: null };
    }
    const unlocked = round.unitsCount >= lowest.threshold;
    const { currentPrice, nextTier } = computePricing(tiers, round.unitsCount);
    return {
      currentPrice: unlocked ? currentPrice : null,
      target: lowest.threshold,
      nextTier: nextTier ? { threshold: nextTier.threshold, price: nextTier.price } : null,
    };
  }

  private forMessage(round: {
    service: { name: string; unitLabel: string; unitLabelPlural: string };
    deadline: Date;
  }): RoundForMessage {
    return {
      serviceName: round.service.name,
      deadline: round.deadline,
      // FEAT-010: the service's own word for a unit, so an SMS says "2 rooms of
      // Painting" rather than "2 units".
      unitLabel: round.service.unitLabel,
      unitLabelPlural: round.service.unitLabelPlural,
    };
  }
}

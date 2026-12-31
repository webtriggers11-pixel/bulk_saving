# ADR-0062: Announce every group buy to its society, remind every second day, and stay silent from 9 PM to 10 AM

**Status:** Accepted (amends ADR-0013: when "closing soon" goes out, and its more-than-one-reminder trigger; amends ADR-0032: its broadcast and quiet-hours triggers)
**Date:** 2026-12-31 · **Deciders:** owner ("it should be notified for all", then approved the plan) + agent · **Work item:** FEAT-052

## Confidence

**Level:** Medium
**Basis:** the mechanism reuses the outbox (ADR-0013) and has unit and integration specs. The numbers (every second day, these hours) are inferred from studies of other products and other countries. Nobody has measured them on our residents.

## Research depth

**Depth:** Quick check. The table with sources is in `loop/work/FEAT-052-round-announcements-and-reminders/plan.md`. What it can and cannot carry:

- The figure that decided the frequency (10% would switch notifications off at one a week, a further 37% at two to five) is a 2017 US survey of stated intention, read as a search extract because the page refused the fetch.
- The experiment that says reminders work (about 15% more sign-ups) was on small firms, not residents. The one that favours three batches a day covered all of a phone's notifications, not one app's.
- The hours match when other senders send (a vendor's guide). That is not evidence that those hours work.
- The primary sources are Google's, on Chrome limiting push from sites that send a lot and are used little.
- No source supported sending at night.

## Context and problem

Only residents who had asked for a service or joined a round heard anything. The owner wants everyone in the society told when a group buy opens, and reminded until the day before it closes, "in morning, in afternoon, and in evening, night". Every extra message also makes it likelier that someone turns notifications off, and then they miss the ones about rounds they joined.

## Options considered

1. **Announce, then remind every second day at a rotating hour, twice on the last day, one message for all open rounds.** Chosen. A 7-day round is 5 messages.
2. **Remind every day.** Rejected: 8 messages for a 7-day round, in the range where most of the people surveyed say they would switch off.
3. **Remind morning, afternoon, evening and night, as first asked.** Rejected: three or four a day, some at night.
4. **Announce only.** Rejected: the owner asked for reminders, and the one strong study found that a deadline without a reminder did not raise sign-ups.
5. **One delayed job per round per reminder.** Rejected: two open rounds would write to the same person twice, and every deadline edit would have to move a set of jobs.

## Decision

Option 1.

- **Announcement:** ROUND_OPENED is staged in the transaction that creates or reopens the round, for every active resident who is not in it. Askers and standing pledges have their own message.
- **Reminder:** one repeating job at 10:00, 13:00 and 19:00 IST. It stages at most one ROUND_REMINDER per person per slot, naming every open round they have not joined. The dates are pure functions in `reminder-slot.rules.ts`. A run over an hour late does nothing.
- **Participants:** "closing soon" goes out at 10:00 IST on the day before the deadline, not 24 hours before it.
- **Quiet hours, 21:00 to 10:00 IST:** rows are staged at once and show in the app; delivery waits for 10:00. A join confirmation is exempt. If the round closes before 10:00, people who are in it hear at night, and the announcement stays in the app only. The send job checks again, so a server started at 22:00 does not send what was due that morning.
- **Not delivered:** a message the round has overtaken (cancelled overnight, or a cancellation of a round that is open again), an invitation to someone who has joined or been switched off since, and "you're in" to someone who has left since. Reopening a round withdraws whatever still waits about it, so a round cancelled and reopened in one night is announced once.
- **Never by SMS:** ROUND_OPENED and ROUND_REMINDER, whatever `SMS_NOTIFICATIONS` says. SMS broadcasts need DLT registration and consent.
- **Switch:** `Resident.roundReminders` off stops reminders and the push of announcements. Nothing else.
- **In-app list:** `GET /notifications` reads the outbox itself, with the push titles and links. `POST /notifications/read` names the newest message that was on screen; a later one stays unread. `readAt` holds that message's time, not the clock's.
- **A phone that is off:** the push service keeps a reminder only until 21:00 that day, and everything else for 24 hours.

## Consequences

- One outbox row per resident per announcement. ADR-0032 expected a paging fan-out job for broadcasts; at a few hundred flats per society, rows are simpler and give the in-app list for free.
- `SENT` with an empty `sentAt` and a `lastError` of "not delivered: …" now means "in the app only". No new status, as in ADR-0058.
- A round opened after 16:00 for the next day gets no reminder: the 19:00 one would fall within three hours of the announcement.
- Everything held overnight goes out together at 10:00, limited by `PUSH_RATE_PER_SECOND`.
- "Closing soon" jobs queued before this shipped keep their old time until the round's deadline is edited. Quiet hours still apply to them.
- A message's text is fixed when it is staged (ADR-0013), so a deadline changed overnight is not in the morning's announcement.

- One phone can still get a message at night: an announcement sent by day to a phone that was off and is switched on at night.
- Rounds that close on different days each have their own last day. Five rounds closing on five days in a row send someone who joins none of them two reminders a day for those five days.
- ROUND_OPENED and ROUND_REMINDER have no SMS behind them. In the rare case that the server dies between claiming a push and queueing it (ADR-0032), that person sees the message only under the bell.
- "You asked, you're in with 1 unit" is not reworded for someone who changes their units the same night.

## Revisit trigger

- After 4 weeks of real use: how many residents turned reminders or push off, and how many joins follow each slot. If few people join after a slot, drop it.
- A society large enough that opening a round feels slow to the admin → move the fan-out to a job.
- An SMS provider with DLT registration and consent, or WhatsApp, for residents without push.

# Plan FEAT-052

**Derived from:** spec.md · **Approved by:** Vivek, 2026-12-31 ("Build all three")

## Approach
- One repeating job at 10:00, 13:00 and 19:00 IST looks at open rounds, picks who is due and stages one combined message per person on the existing outbox (ADR-0013). Dedupe key per person per slot, so a retry never doubles.
- **Migration (additive, needs the owner's OK):** notification types ROUND_OPENED and ROUND_REMINDER; `Resident.roundReminders Boolean @default(true)`; `Notification.readAt DateTime?`.
- API: list my notifications, mark read, reminder preference. Web: bell and list, Profile switch.
- ADR-0062. Confidence Medium. Revisit after 4 weeks of real use: push turned off, joins after each slot.
- Needs VAPID keys in the local `.env` to test push (not set today).

## Research (2026-12-31)
| Finding | Source | Strength |
|---|---|---|
| Would switch notifications off: 10% at 1 a week, a further 37% at 2–5, a further 33% at 6–10 | Localytics survey, 1,000 US users, 2017, via marketingprofs.com/charts/2018/33486 | Stated intention, old, US; read as a search extract, the page refused the fetch |
| More non-personal pushes → more uninstalls and fewer opens (17,500 users, 7 weeks) | Innovative Marketing, May 2021, doaj.org/article/32f944560a3f4051b62e902b2300f23b | Experiment; read as a search extract |
| Reminders raised sign-up by about 15%; deadlines alone did not (33,978 firms) | povertyactionlab.org, "Why small firms fail to adopt profitable opportunities" | Strong experiment, different setting |
| Three batches a day (9 AM, 3 PM, 9 PM) lowered stress; hourly batches barely helped (237 people, India) | Fitz et al. 2019, doi 10.1016/j.chb.2019.07.016 | Experiment on ALL of a phone's notifications, not one app |
| Senders cluster at 7–9 AM, 12–2 PM, 6:30–8:30 PM | doc.batch.com, best time to send push | Vendor; what senders do, not what works |
| Opens 4.5–5.1% for 8 AM–7 PM, 3.2% at 11 PM | Batch 2025 benchmark | Search extract only; NOT found on the page fetched |
| Chrome limits push for sites that send a lot with little use, and removes permission from noisy unused sites (installed apps exempt from removal) | developer.chrome.com/blog/web-push-rate-limits (Jan 2026); blog.google/chromium/automatic-notification-permission (Oct 2025) | Primary |
| Promotional-type SMS only 10 AM–9 PM since Oct 2025 | smsgatewayhub.com, textguru.in | SMS vendors; the TRAI order itself was not found |

**What it means:** daily reminders would put a week-long round at 8 messages, where most people in the survey say they would switch off. Every second day keeps it at 5. No source supports night or late-night sends.

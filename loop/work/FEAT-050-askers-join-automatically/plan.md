# Plan FEAT-050

**Derived from:** spec.md · **Approved by:** Vivek, 2026-12-31 ("Build all three")

- `createRound` and `reopen`: inside the existing transaction, create participants (1 unit each) for the askers, raise `unitsCount` by that number under the round lock, stage SERVICE_ASK_OPENED with new wording, delete exactly those asks. The code stays in `RoundsService`, the only owner of `unitsCount`.
- Web: ask card copy, New round context line.
- No migration, no dependency.
- ADR-0060 (amends ADR-0033 §2). Confidence Medium, judgment call. Revisit if many auto-added people leave.
- Risk: enough askers can unlock the first price at once. Intended.

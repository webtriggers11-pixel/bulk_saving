# Plan FEAT-051

**Derived from:** spec.md · **Approved by:** Vivek, 2026-12-31 ("Build all three")

- **Migration (additive, needs the owner's OK):** `Service.basic Boolean @default(false)`.
- Switching on creates the MISSING `ServiceOffering` rows only, in the same transaction. An existing row with `enabled = false` is an admin's choice and is left alone (AC2, AC4).
- Creating a society also creates offerings for active basic services, in the same write.
- Web: the switch on the admin Services page with a confirm sheet (AC6); a "Basic" tag in the per-society list.
- ADR-0061. Confidence High, judgment call.

# Plan FEAT-053 — Vendor rating before joining

**Derived from:** spec.md · **Approved by:** not yet

## Technical approach
- New nullable `Round.plannedVendorId`, separate from `vendorId`: reopening is refused once `vendorId` is set, and ratings are counted through it (ADR-0012, ADR-0017).
- `GET /rounds` adds `vendorRating: { average, count, jobs } | null` per open round. One grouped read for the page's vendors, not one per round. Computed on read, as ADR-0017 decided. The other round responses are unchanged: the page refetches the list after a join.
- The vendor picker used by the assign form moves into its own component and is reused on the New round page and in the edit form.

## Data model / contracts
- **Migration (additive, needs the owner's OK):** `Round.plannedVendorId String?` → Vendor, with an index.
- `CreateRoundBody.plannedVendorId?`, `UpdateRoundBody.plannedVendorId?` (null clears it); an unknown vendor is a 404, an inactive one a 400 VENDOR_INACTIVE.
- `RoundDto.vendorRating?`; admin round summary gets `plannedVendor`.

## New decisions required
ADR-0063, planned vendor and a rating without a name. Confidence Medium · judgment call. Revisit if residents ask who the vendor is, or if direct bookings turn out not to be a problem.

## Risks
- The vendor changes after people joined because of the rating. The booking message already names the vendor and price; leaving is not possible after closing (today's rule).
- Few ratings at the start, so most cards will say "Not enough ratings yet" for a while.

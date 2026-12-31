# ADR-0061: A basic service writes a row into every society; an existing row always wins

**Status:** Accepted (extends ADR-0009; the per-society switch there is unchanged)
**Date:** 2026-12-31 · **Deciders:** owner ("Build all three") + agent · **Work item:** FEAT-051

## Confidence

**Level:** High
**Basis:** it adds one column and reuses the `ServiceOffering` rows that already decide what a society sees. Nothing that reads the catalog changes.

## Research depth

**Depth:** Judgment call, on the repo's own code. No external sources.

## Context and problem

A new society starts with no services, and the admin switches each one on by hand. The owner wants some services on in every society from the start, with the option to turn one off for a single society.

## Options considered

1. **A `basic` flag on `Service`, and real `ServiceOffering` rows written when it is switched on and when a society is created.** Chosen. Every existing read (catalog, asks, opening a round, admin list) keeps working unchanged.
2. **A flag only, worked out when reading: basic services count as offered unless a row says otherwise.** Rejected. It writes nothing and cannot miss a society, but every place that reads offerings must learn the rule, and one that forgets shows the wrong catalog. Switching the flag off would also take the service away from every society without a row, which the owner ruled out.
3. **A template society whose services are copied to new ones.** Rejected: it says nothing about existing societies, and the rule is hidden in a society that is not real.

## Decision

Option 1.

- **On** creates an enabled row, with no price, for every society that has none, in the same transaction as the flag. A row that exists is not touched, on or off. "Off" is therefore an admin's choice that survives any number of flag changes.
- **Off** changes the flag only.
- **A new society** gets a row for every basic service in the transaction that creates it. Inactive services are included: residents do not see them, and otherwise activating one again would leave newer societies without it.
- **One lock for both.** Switching on and creating a society take the same `pg_advisory_xact_lock` first. Without it, each could read before the other commits and that society would miss the service for good. Switching on also locks the societies it is about to write to (`FOR KEY SHARE`), so one deleted at that moment is skipped rather than failing the request.

Both writes live in `modules/catalog/basic-services.ts`.

## Consequences

- Good: AC4 needs no new control. The existing switch per society already writes the row that wins.
- Switching on cannot be undone in one step: switching off leaves the rows, so an admin who picked the wrong service turns it off society by society, or makes the service inactive. The confirm sheet gives the count beforehand for this reason.
- Society creation is serialised with other society creations and with switching a service on. Both are rare admin actions.
- Only `SocietiesService.create` gives a society its basic services. One inserted another way (a seed, a script) has none until each service is switched on again.

## Revisit trigger

If societies are ever created in bulk or by residents, where one lock for all would queue them, or if switching on grows slow enough to notice (thousands of societies): write the rows in one `INSERT … SELECT`, or move to option 2.

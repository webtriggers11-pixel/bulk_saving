# FEAT-051 — Basic services that every society gets

**Status:** in-progress · **Priority:** P1 · **Owner:** Vivek · **Opened:** 2026-12-31

## Problem / Why
Owner: "some basic services that is must initial for all the societies that I can toggle it on from admin dashboard … If we want, I can disable it for some others". Today a new society starts with no services; the admin enables each one by hand.

## Acceptance criteria
- [x] AC1: each service in the admin has a "Basic: every society gets it" switch.
- [x] AC2: switching it on offers the service in every existing society, except where an admin had already turned it off.
- [x] AC3: a new society starts with every basic service on.
- [x] AC4: an admin can turn a basic service off for one society, and it stays off.
- [x] AC5: switching Basic off changes no existing society; it only stops applying to new ones.
- [x] AC6: before switching on, the admin sees how many societies will get it.

## Out of scope
Prices per society (exists already), opening group buys automatically.

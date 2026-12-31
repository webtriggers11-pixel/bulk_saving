# ADR-0059: Everything listens on this machine only unless `LISTEN_HOST` or a deploy opens it

**Status:** Accepted (refines ADR-0006; removes the exposure ADR-0037 noted as "Nest binds every interface")
**Date:** 2026-12-31 · **Deciders:** owner ("Make it the default") + agent · **Work item:** CHORE-030

## Confidence

**Level:** High
**Basis:** measured on the owner's laptop: before, Docker's port bindings had no host address and Nest was called without one; after, with the committed compose file and backend running (2026-12-31 14:21), every port refused a connection on the Wi-Fi address and answered on loopback.

## Research depth

**Depth:** Judgment call. Standard Node and Docker Compose behaviour, checked by running it; no external sources.

## Context and problem

On any shared Wi-Fi, `docker compose up -d` published Postgres (password `postgres`) and Redis (no password) to the whole network, and `pnpm --filter backend dev` did the same for the API, which in dev mode accepts a fixed OTP. The Vite and Astro dev servers already listen on loopback by default.

## Options considered

1. **Loopback by default; `LISTEN_HOST` opens the API; the Docker image sets it to `0.0.0.0`.** Chosen. One rule, visible where the exception is made.
2. **Loopback unless `NODE_ENV=production`.** Rejected: the laptop itself runs `NODE_ENV=production` in real-SMS mode (TEST_LOGINS.md), so it would be exposed again.
3. **A Windows Firewall rule.** Rejected: per machine, needs admin rights, and a fresh clone is still open.
4. **Name the variable `HOST`.** Rejected: some shells and tools export it as the machine's name, which would open the API by accident.

## Decision

Option 1. `docker-compose.yml` publishes `127.0.0.1:5442` and `127.0.0.1:6399`. `startListening()` in `bootstrap.ts` is the one place the API starts listening. `LISTEN_HOST` must be an IP address or blank; anything else refuses to boot. `docker-compose.prod.yml` is unchanged: publishing there is the deploy's job.

## Consequences

- Good: a fresh clone is private by default, in every mode.
- Testing from a phone on the same Wi-Fi now needs `LISTEN_HOST=0.0.0.0` (steps in STACK.md).
- An API run outside our image, on a host whose reverse proxy is on ANOTHER machine or container, must set `LISTEN_HOST`. The demo server's nginx reaches the API over 127.0.0.1 (ADR-0053), so it should need nothing; not checked on the server.
- The image listens on IPv4 only (`0.0.0.0`); before, Node chose `::` where IPv6 existed. A platform that routes to containers over IPv6 needs `LISTEN_HOST=::`.

## Revisit trigger

If the API is hosted on a platform that builds without our Dockerfile or routes over IPv6, or if phone testing becomes a daily need.

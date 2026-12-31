# CHORE-030 — Dev services answer this laptop only, by default

Owner, 2026-12-31: "start all services only open on my laptop no other device", then "Make it the default". ADR-0059.

## Acceptance
- AC1: `docker compose up -d` publishes Postgres and Redis on 127.0.0.1 only.
- AC2: the API listens on 127.0.0.1 in every `NODE_ENV` unless `LISTEN_HOST` says otherwise; a value that is not an IP address refuses to boot.
- AC3: the production image still listens on every address.
- AC4: the docs say how to open it for a phone on the same Wi-Fi.

## Tasks
- [x] T1. Compose ports, `LISTEN_HOST`, Dockerfile, docs, tests, ADR-0059
- [ ] T2. V1, V2, V3
- [ ] T3. Dev services restarted on the new defaults; Wi-Fi address refused on every port

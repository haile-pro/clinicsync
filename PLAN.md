# ClinicSync delivery plan

Build a public portfolio demo of a single outpatient clinic in Addis Ababa. All names, activity and visits are synthetic. Local development comes first. Publication and hosting are separate decisions.

## First usable release

1. **Queue and workflow** — Reception can issue tickets, find patients, filter by service and see the visit history. A clinician claims a waiting ticket, then completes or returns it. Use consistent names, accessible controls and a compact desktop and mobile layout.
2. **Authority and recovery** — PostgreSQL owns ticket order and visit state. Store a registration on the device before attempting delivery. Make retries safe even when the first response is lost. Require a server confirmation for claims and guard each transition with a version check.
3. **Two workstations** — Show connection and pending work per desk. Push changes across desks. Allow the user to simulate going offline, reload, reconnect and inspect the resulting history. Demonstrate two competing claims against one real ticket.
4. **Verification** — Exercise the API against SQL, simulate a lost response and a stale claim, and use browser tests for offline reload, reconnect, multiple sessions and a mobile viewport. Document invariants, remaining limits and how to reproduce the results.

## Second release

- Opt-in bilingual announcements, a local speech fallback and a separate waiting-room screen.
- Per-process performance dashboard and an isolated HTTP benchmark for repeated deliveries and queue reads.
- Tests for real audio output, interrupted announcements, privacy, replay behavior and latency statistics.

## Version 0.3

- Isolated browser demo with the same SQL queue and device-local fictional visits.
- Registration review after a refused delivery, receipt migration, database generation tracking and request limits.
- Three repeatable benchmark runs, PostgreSQL and PGlite verification, isolated browser tests and a release checklist.
- Continuous verification for pushes and pull requests. Manually triggered static deployment after successful verification.

## Subsequent milestones

- Evaluate pronunciation with Amharic-speaking staff and validate audibility in the target environment.
- Test sustained multi-clinic workloads and add distributed tracing when deploying multiple API instances.
- Before any clinical pilot, scope identity, role enforcement, data minimization, device retention, audit access and recovery with the clinic. This demo must only use fictional records.

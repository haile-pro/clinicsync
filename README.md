# ClinicSync

**An offline-first outpatient queue with Amharic and English announcements.** Built with React, TypeScript, NestJS and PostgreSQL for a fictional clinic in Addis Ababa.

Reception can keep checking people in during a network outage. A saved registration survives a browser restart. If the server accepts a visit and the reply gets lost, retrying returns the original ticket. Consultation rooms need confirmation before calling a ticket, so two clinicians cannot claim it at once.

**Try it in under a minute** · Open **Demo tools** and run the competing claim test. Two rooms request the same ticket. One wins. Return the ticket, take reception offline and save a sample visit. Reload the page and reconnect to see the assigned number.

[Browser demo setup](#isolated-browser-demo) · [Run the full stack](#run-locally) · [Architecture](#architecture) · [Verification](#verification) · [Release guide](docs/release.md)

![ClinicSync patient queue on desktop](docs/queue.png)

[Waiting room](#waiting-room-and-announcements) · [Performance](#measure-performance) · [Mobile view](docs/mobile.png) · [Activity log](docs/activity.png) · [Workstations](docs/workstations.png) · [Sync center](docs/sync-center.png) · [Competing requests](docs/claim.png) · [How synchronization works](docs/protocol.md) · [Build plan](PLAN.md)

## Architecture

```mermaid
flowchart LR
    R[Reception and four desks] -->|Save first| I[(IndexedDB outbox)]
    I -->|Retry using the same command ID| A[NestJS API]
    A -->|One transaction| Q[(PostgreSQL or PGlite)]
    A -->|Revision hints| R
    A -->|Ticket and room only| W[Waiting room]
    W -->|Ticket number and room| S[Speech worker]
```

The database owns queue order, ticket versions and room occupancy. A single clinic cursor serializes writes. Each transaction records its receipt and activity together. The waiting room gets a separate projection that omits names, visit IDs and services. [Read the consistency rules and failure scenarios](docs/protocol.md).

**Measured locally** · In three runs of 1,000 requests each, 300 four-room races produced 300 winners and 900 expected conflicts. The API recognized 600 retries. There were no server errors. [Workload, latency and limits](docs/measurements.md).

## Isolated browser demo

For a public portfolio, use the static build. It runs the same SQL transitions in a web worker and offers fictional sample names. Desks in the same browser profile share a queue. Other visitors get their own database. No running API, environment variables or shared database are required.

```sh
npm ci
npm run build:demo
npm run preview:demo
```

Open [the preview](http://127.0.0.1:4199/). The first load downloads the embedded database engine and caches the application. Use an up-to-date browser with site storage enabled. The Performance view reports timings from the current tab. Run the full stack below to test network traffic between machines.

## Run locally

Use Node.js 24 LTS and npm. The default setup runs the full application on one local port. An embedded PostgreSQL database seeds 38 fictional visits the first time it opens.

```sh
npm ci
npm run build
npm start
```

Open [Reception](http://127.0.0.1:4180/) and [Room 2](http://127.0.0.1:4180/?desk=room2) in separate tabs. Let the first online load finish so the browser can install the offline shell. The app shows times in East Africa Time.

For frontend hot reload, run `npm run dev` with port 4180 free and open [Vite](http://127.0.0.1:5173/). The production build enables the service worker for offline reloads.

## Try the failure cases

**Connection loss**

1. In Reception, open **Demo tools** and choose **Go offline**. Room 2 stays connected.
2. Select **Check in patient**, then **Use sample patient** and **Save offline**.
3. Reload Reception. The pending visit remains visible. Room 2 has no copy yet.
4. Choose **Reconnect**. Search for the name on both desks. Each should show one matching visit with the same ticket number. Check **Activity log** for the registration.

**Two competing claims**

1. Make sure two rooms are available and there is at least one synced waiting ticket. The initial demo has both.
2. Select **Demo tools** and **Run claim test**. Two requests race with the same ticket version.
3. One request gets HTTP 201, the other HTTP 409. Select **Return test ticket** to free the room and repeat the experiment.

**Normal operation**

Use **Call next** to select the earliest confirmed waiting ticket for the chosen service. Confirm the room, open the ticket and choose **Complete visit** or **Return to queue**. Offline check-ins receive a queue position when the server accepts them. The arrival time remains the time the desk recorded.

## Waiting room and announcements

![Waiting room with bilingual instructions, a ticket number and a consultation room](docs/waiting-room.png)

1. On the reception screen, select **Waiting room**. The [display](http://127.0.0.1:4180/display.html) opens in its own tab. Use the expand control for a full-screen view.
2. Choose **አማርኛ + English**, **አማርኛ** or **English** and select **Enable sound**. The browser remembers the language. Every new page starts muted. Enable one speaker per physical room.
3. Use **Replay** on the display to hear the current ticket. In Reception, use **Call next** and confirm the room. For an existing consultation, open its ticket and select **Announce again**. The latter sends a fresh call to connected displays without changing the start time.

The display uses its own endpoint. It receives ticket numbers, rooms, counts and ordering revisions. It never fetches the staff queue. Names and services stay off the screen and out of speech. The board clears during a disconnect and resumes silently when it reconnects.

**Amharic** uses a [local set of spoken prompts](server/amharic/README.md). The worker reads the ticket one digit at a time, pauses, then plays the complete room instruction. Try [A-028 going to Room 1](http://127.0.0.1:4180/api/voice/am/28/room1) or [A-009 going to Room 4](http://127.0.0.1:4180/api/voice/am/9/room4) while the server is running. These links play sample audio without changing the queue. If the recording cannot play, the browser tries an installed Amharic voice.

To use your own recordings on this computer, put a [complete local voice pack](server/amharic/README.md#use-a-private-recording) in `.voice/amharic/`. Restart the server to pick up new recordings. Network deployments continue to use the demo voice.

**English** uses the installed local voice first. A server worker uses [eSpeak NG via Echogarden](https://github.com/echogarden-project/espeak-ng-emscripten) if that voice is missing or fails. The source package references the GPL-3.0 engine through npm and uses the OFL-licensed Noto Sans Ethiopic font.

Both languages work on the clinic network without internet access. The display must stay connected to the clinic server. The demo Amharic prompts use the [MMS Amharic model](https://huggingface.co/facebook/mms-tts-amh) under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Use separately licensed recordings for commercial use. Have a fluent speaker check comprehension on the intended speakers before relying on the announcements.

## Measure performance

![Five-minute performance dashboard](docs/performance.png)

Open **Performance** from the staff sidebar. The dashboard refreshes every five seconds. Select **Pause** to inspect a snapshot and **Refresh** to update it manually. Requests, conflicts, replays and server errors cover the last five minutes. Memory, uptime and open event streams reflect the current API process.

Tabs in the same browser can share one event stream, so all five workstations and the waiting-room display can run together. The stream count measures network connections. It does not count tabs or users.

After a build, run `npm run benchmark`. This starts a disposable in-memory database and a server on an OS-assigned loopback port. Eight clients deliver 100 registrations twice each, then make 100 staff reads and 100 display reads. In the second phase, four rooms race for each of the 100 tickets, replay the winning command and complete the visit. The test checks 1,000 measured responses, 200 replays, 300 expected conflicts and 300 committed events. It leaves the normal demo database alone. [Benchmark method and limitations](docs/measurements.md).

## Code map

| Area | Responsibility |
|---|---|
| [Client](client/main.tsx) | React and TypeScript, responsive queue, service filters, room selection and demo controls |
| [Local synchronization](client/sync.ts) | IndexedDB via Dexie, per-desk outboxes, reconnects and server-sent invalidations |
| [Contract](shared/queue.ts) | Runtime validation with Zod and shared command types |
| [API](server/main.ts) | NestJS HTTP routes, server-sent events and built assets |
| [Queue](server/queue.ts) | Command receipts, guarded state changes and an ordered activity stream |
| [Storage](server/database.ts) | One SQL transaction interface for PGlite and PostgreSQL |
| [Display feed](client/boardFeed.ts) | Independent snapshots and revision tracking for the waiting room |
| [Announcements](client/announcer.ts) | Ordered, cancellable bilingual playback and fallback to the [speech worker](server/speech-worker.mjs) |
| [Monitoring](server/performance.ts) | Bounded server timings and per-operation counts |

## Verification

```sh
npm run format:check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run build:demo
npm run test:demo
npm run benchmark
npm run check:release  # in a Git checkout
```

The [database tests](tests/queue.test.ts) exercise repeated deliveries, stale updates, concurrent claims, occupancy and data validation. The [browser tests](e2e/clinic.spec.ts) start a disposable in-memory server on port 4198. They exercise real network loss, five queued registrations, a dropped acknowledgement, competing HTTP requests, mobile layouts and completion. The [display tests](e2e/display.spec.ts) check the redacted feed, bilingual playback, speech failures, offline recovery and actual API counters. To use an installed Chrome build on Windows, run `$env:BROWSER_CHANNEL = 'chrome'` before the browser tests.

[CI](.github/workflows/verify.yml) is configured to repeat the transaction tests against a fresh PostgreSQL 17 service. Set `TEST_DATABASE_URL` only to a dedicated disposable test database. It creates tables and writes test records.

## Runtime choices

| Variable | Default | Effect |
|---|---|---|
| `HOST`, `PORT` | `127.0.0.1`, `4180` | Local binding |
| `CLINIC_DATA_DIR` | `.data` | PGlite data directory. Use `memory://` for a disposable demo |
| `DATABASE_URL` | unset | Use a dedicated PostgreSQL database in place of PGlite |
| `CLINIC_VOICE` | local if available | Use `demo` to force the packaged prompts even on loopback |
| `SEED_DEMO` | `true` | Set to `false` before first launch for an empty queue |

Optional container run with local access and a named data volume

```sh
docker build -t clinicsync .
docker run --rm -p 127.0.0.1:4180:4180 -v clinic-demo:/app/.data clinicsync
```

The embedded database is for a single process. Use a dedicated PostgreSQL database for concurrent servers. Event notifications are local to the connected process, with a periodic refresh as a fallback. There is no multi-clinic routing or role enforcement.

## Scope

**Portfolio simulation for fictional data only.** The service worker caches static assets. Staff browser storage holds fictional records, including pending visits. Clearing site data removes unsent check-ins. The waiting-room view is a separate presentation surface on the same origin. Anyone who can reach this unauthenticated demo can access the staff API. Use synthetic records only.

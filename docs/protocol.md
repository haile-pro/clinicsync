# Synchronization and consistency

A workstation is a demo identity in a URL. Browser storage and simulated outages are partitioned by workstation. Different tabs using the same desk share its pending writes.

## What must stay true

- One command ID has at most one committed effect. The server rejects a replay whose validated content differs.
- A ticket has at most one current room. A room has at most one current consultation.
- A stale action cannot silently apply to a later version, even if a ticket returns to waiting.
- A successful write updates the visit, stores its receipt and increments the clinic revision in the same database transaction.

## Registration

```mermaid
sequenceDiagram
  participant Desk
  participant IndexedDB
  participant API
  participant PostgreSQL
  Desk->>IndexedDB: Save command with UUID
  IndexedDB-->>Desk: Show pending visit
  Desk->>API: Deliver command when connected
  API->>PostgreSQL: Lock queue cursor, look up receipt
  PostgreSQL-->>API: Commit one ticket and event
  API--xDesk: Acknowledgement lost
  Desk->>API: Retry identical command
  API-->>Desk: Original receipt
  Desk->>API: Request latest snapshot
  Desk->>IndexedDB: Store snapshot and clear acknowledged UUIDs atomically
```

The event table stores a SHA-256 digest of the normalized JSONB command. Reordering input keys preserves a receipt. Changing a value with the same command ID returns a conflict. Startup converts older JSON receipts in a single transaction. This removes a second readable copy of the submitted name from the event table. The visits table and desk caches still contain the fictional name. Digests serve replay comparison and provide no confidentiality guarantee.

The registration UUID is also the ticket's stable ID. A sequential display number belongs to the server. Separate manual submissions receive separate IDs even when the names are the same. Two people with matching names may be distinct patients.

One delivery loop per tab retries after 1, 2, 4, 8 and 16 seconds and then every 30 seconds. A connection change or manual sync can trigger another attempt. Multiple tabs may send the same pending command. Correctness depends on the transaction, not on client timing.

A validation refusal for one registration leaves that item saved for review while later registrations continue. The snapshot clears a pending row only when ID, station, name, service and arrival time agree. A transport failure stops the batch until the next connection attempt.

## Calling a patient

A claim carries a ticket ID, its observed version and the proposed room. The SQL update requires the expected version and a waiting state. The first write moves the visit to consultation and increments the version. The second sees a changed version and receives HTTP 409. A partial unique index protects the room. Completion and return also require the recorded owner. A return keeps the original number and clears the call time.

The API serializes writes for this one clinic on a row lock. Reads take the corresponding shared lock to keep the revision, visits and events consistent. This simple approach trades throughput for a single well-defined order. At higher volume, benchmark the lock and snapshot size before separating queues or adding incremental reads.

## The waiting-room feed

Desks and displays in the same browser partition share one event stream. An exclusive Web Lock chooses the tab holding the connection. BroadcastChannel distributes revision numbers and refresh signals only. Closing that tab transfers the lock to a waiting tab and triggers a refresh. Without these browser capabilities each tab polls instead. Staff and lobby windows still fetch their own distinct snapshots.

The display has its own HTML entry point, query and response type. Each current consultation carries its latest claim or recall revision. A recall preserves the original call timestamp, checks the owner's version and appends one new event. A retry of that command returns the original receipt.

The first successful read establishes the audio cursor. On later reads the display queues active calls newer than that cursor, oldest first. It removes superseded or returned tickets from playback and checks the feed every six seconds as a fallback to revision events. The display goes blank with a connection warning on a failed read. On reconnect it shows the current state without playing a backlog. Playback is best effort per enabled device. Multiple displays with speakers enabled will each speak.

The server accepts a validated locale, positive ticket number and one of four rooms. It never accepts arbitrary speech text or filenames. The Amharic worker assembles a ticket prefix, separate digit clips including leading zeros and a complete room instruction from 15 local prompts. It checks each file's format before caching its PCM samples. The display uses an installed local Amharic voice if the server audio fails. English uses an installed local voice first and falls back to the server's English synthesizer. In bilingual mode a failure in one language still allows the other to play. The server caches up to 32 completed or pending calls, limits work to 16 concurrent jobs and stops an unresponsive worker after eight seconds.

## HTTP surface

| Method | Path | Result |
|---|---|---|
| GET | `/api/ready` | Database readiness probe without records or environment details |
| GET | `/api/queue` | Consistent snapshot of the revision, visits and events |
| POST | `/api/commands` | Receipt with ticket ID, revision and replay flag. Invalid payloads get 400 and conflicts get 409 |
| GET | `/api/changes` | Server-sent revision hints and heartbeat messages |
| GET | `/api/display` | Current room calls, up to six waiting ticket numbers, total waiting and revision |
| GET | `/api/voice/:locale/:number/:room` | WAV speech for a numeric ticket and room. Example path `/api/voice/am/29/room2` |
| GET | `/api/performance` | Per-process rolling API measurements, current memory and open stream count |

The browser reads a snapshot on connection, after writes, when returning to a visible tab, when notified of a newer revision and every 30 seconds. Within a database generation a delayed response cannot overwrite a higher local revision. A newly created database gets its own generation UUID so a high cached revision cannot suppress a fresh snapshot. Only the snapshot and outbox transaction removes acknowledged entries.

## Demo limits

- In-flight commands can already have reached the server when connectivity changes. A timed-out claim requires checking the queue before trying again.
- Pending check-ins survive ordinary reloads but cannot survive device loss, storage eviction or a user clearing browser data.
- All desks are trusted simulations. Anyone who can reach this server can act as a room. This is why local binding, synthetic records and a dedicated database are the defaults.
- Keep one clinic per origin. Changing databases while registrations are pending could forward the saved visits to a different queue. Use a fresh browser profile for an unrelated test and confirm that all pending registrations have synced before clearing storage.
- The current queue is a small dataset. The dashboard counts visits in the dataset, with trend lines reconstructed from visit timestamps over two hours. The mean wait covers visits with a call timestamp. Returning a ticket clears that timestamp, while the activity log retains prior calls.

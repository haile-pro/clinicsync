# How ClinicSync measures requests

The API records an operation name, duration, response status, replay flag and timestamp when each measured HTTP response finishes. It does not retain request bodies, paths containing ticket numbers, patient identifiers or speech content in the monitor.

**Latency.** Durations use the monotonic process clock and include application handling through HTTP response completion. They exclude client rendering, playback time and the network round trip. The median and p95 use the nearest rank among all measured responses in the window, including errors. An empty sample shows a dash.

**Window.** The process retains the last 10,000 samples and reports those in the most recent five minutes. Twenty 15-second intervals form the volume chart. If the buffer overwrites a sample still inside the window, a warning appears. A restart clears the observations. Monitoring reads and server-sent events are excluded from timings. The connected stream count measures open event subscriptions, not unique people.

**Failures.** HTTP 409 conflicts appear separately from other client errors and 5xx responses. A successful retry with an existing command ID counts as a replay. Client speech using an installed device voice bypasses the local voice endpoint.

## Reproduce the benchmark

Run `npm run build` followed by `npm run benchmark`. The script always creates its own server with an empty, in-memory PGlite database. It binds to an ephemeral loopback port and ignores the configured database URL. Eight workers issue 200 registration deliveries for 100 visits, then 200 read requests divided equally between the staff queue and the display. The second phase races four rooms for each ticket at the same observed version. It checks one success and three conflicts before replaying the winning command and completing the visit. This releases the room before the next race. Setup, monitoring reads and final verification sit outside the measured 1,000 requests.

### Three local runs

Windows, Node.js 26.3.0, in-memory PGlite on the same machine. Each run started with an empty database. The wall times describe the two client workloads separately. The p95 column covers all 1,000 measured server responses, including expected conflicts.

| Run | First 400 requests | Next 600 requests | Overall p95 | Replays | Expected 409s | 5xx |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 2,109 ms | 3,499 ms | 26.9 ms | 200 | 300 | 0 |
| 2 | 3,199 ms | 4,402 ms | 50.5 ms | 200 | 300 | 0 |
| 3 | 2,581 ms | 4,497 ms | 27.5 ms | 200 | 300 | 0 |

Each run finished with 100 distinct tickets at version 3. The 300 committed events comprised 100 registrations, 100 claims and 100 completions. The other 700 responses comprised 200 reads, 200 idempotent replays and 300 rejected claims. [Raw counters for all three runs](benchmark.json).

This short benchmark checks counter accuracy and retry behavior on one computer. It does not establish production capacity, voice playback latency, durability under disk failure or performance of a remote PostgreSQL deployment.

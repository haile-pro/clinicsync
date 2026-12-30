# ClinicSync release guide

## Choose the right build

| | Browser demo | Full stack |
|---|---|---|
| Entry point | `dist/showcase/index.html` | `node dist/api/server/main.js` |
| Audience | Portfolio visitors using sample names | Developers on a trusted local machine |
| Authoritative state | PGlite in a browser worker, saved in IndexedDB | NestJS with PGlite or a dedicated PostgreSQL database |
| Coordination | Tabs sharing a browser profile and origin | HTTP, database transactions and a revision stream |
| Performance data | Timings from this tab | API response timings and process measurements |
| Audio | Packaged demo clips and device speech | Speech worker and device speech, optional local recordings |

**Use only fictional records.** The API trusts every connected workstation. Do not expose the full server to the public internet. The browser demo is designed for a static host and does not require database credentials. Tabs sharing the same site and browser profile can see each other’s sample visits.

## Check the build

Run these commands from a Git checkout with Node 24.

```sh
npm ci
npm run format:check
npm run build
npm run build:demo
npm run check:release
npm test
npx playwright install chromium
npm run test:e2e
npm run test:demo
npm run benchmark
```

The release check reviews tracked paths, checks the 15 synthetic prompts against the [approved manifest](../server/amharic/public.json) and limits the static output to the expected assets. Both builds reject replacements for those 15 source files. The English fallback vocabulary is rendered by the build. Keep personal recordings in the ignored local directory and keep the original takes outside the checkout.

## Publish the isolated demo

**Vercel** · Import a clean source checkout. The [project configuration](../vercel.json) builds the static preview and serves only `dist/showcase`. Leave credentials and storage integrations empty. A built static archive can also be extracted and served directly over HTTPS with its own `index.html` at the root.

**GitHub Pages** · Enable GitHub Actions as the Pages source in the repository settings. From the Actions tab run **Verify ClinicSync** on **main** and select the deployment checkbox. [The workflow](../.github/workflows/verify.yml) verifies the builds and tests first. Only a manually requested deployment from main receives Pages write permission. A normal push runs checks only. See [GitHub’s custom workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

Never upload the project directory or the full `dist` directory as a static site. Host the contents of `dist/showcase` only. Keep the site on a dedicated origin. A local server running on loopback may serve personal recordings when they exist. Do not forward that port.

## Smoke test after deployment

1. Open the demo in a fresh browser profile and confirm 38 fictional visits, including 10 waiting.
2. Open a second desk from Workstations. Take reception offline and save a sample visit. Reload reception, reconnect and search for that visit on both desks. Each should show the same ticket.
3. Run the claim test and verify one acceptance and one conflict. Return the ticket.
4. Open the waiting room, enable sound and replay a call. Check both languages and confirm no names appear.
5. Open the same URL in a second browser profile. The added sample should be absent. Performance should identify browser measurements.

New visitors load the database engine on their first visit. Later navigation can use the cached shell. A browser profile with blocked storage cannot persist pending check-ins. Clearing site data removes both the demo queue and unsent desk entries.

## Full-stack limits

The demo has no sign-in, role policy, clinic partitioning or retention schedule. Staff views contain names, services and timestamps. The public display receives a limited projection, but both views share an origin. The command digest is an equality check. Browser storage and the visits table remain readable on the device. No claim of clinical validation or regulatory compliance is made.

The PostgreSQL driver bounds connection and statement waits. The default embedded backend accepts a single application process. Snapshots currently include the full visit and event history, and the write cursor serializes commands. Test larger histories, backups, restore procedures, access controls and multi-process notifications separately before considering deployment beyond a demonstration.

For upgrades, stop the app and back up the local data directory first, or snapshot the dedicated PostgreSQL database. Version 0.3 assigns a persistent queue generation and converts legacy JSON receipts into fingerprints at startup. Rolling back an upgraded database requires restoring the matching backup. Never send privately recorded prompts or database snapshots with a release.

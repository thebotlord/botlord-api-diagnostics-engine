# Botlord API Diagnostics Engine

A high-fidelity, deterministic simulation environment designed to replicate complex API failure modes, idempotency conflicts, and transport-layer timeouts in a controlled local environment.

Botlord gives support engineers a repeatable investigation workspace: compose a request, trace correlated evidence, recover safely, and prepare a clear stakeholder handoff. Every credential, recipient, message and webhook is synthetic. Drafts are editable and never sent.

## Run and test

Requires Node.js 20 or newer. No installation, dependencies, build step, environment secrets or internet connection is required.

```sh
npm start
# Open http://127.0.0.1:3000
npm test
```

`node server.js` starts the same server. Set `PORT` to change the local port. The listener binds exclusively to `127.0.0.1`.

## Specification & Scope

The product models messaging REST API troubleshooting, authentication, SMS/MMS deliverability concepts, webhook reduction and bounded structured request logs. It demonstrates JavaScript, Node.js and browser platform engineering. TypeScript, Python, React, Next.js, Electron, Tailwind CSS, PostgreSQL/Supabase and billing integrations are ecosystem context, not runtime dependencies or services implemented here.

Scenario version 1.0 uses seed 179 and an explicit logical clock. IDs come from a seeded generator; no outcome depends on elapsed real time. A 160ms UI delay only demonstrates loading. Valid fixture credentials, expired credentials, token-bucket limits, transport interruptions, idempotency conflicts, acceptance, delivery and carrier filtering are local models, not predictions of a provider's behaviour.

## Three guided demo flows

1. **Authentication recovery.** Start with Expired credentials. Submit using `fixture_expired`; inspect the 401 response and correlation ID. Rotate fixture, then Retry last request. The 202 response proves access recovery. Open Draft → Customer update to edit the observed explanation.
2. **Ambiguous timeout.** Select Timeout after acceptance and run once. Inspect Message: acceptance and terminal delivery exist despite the transport timeout. Retry last request with the unchanged key to recover the same message ID. Change the body and run again using that key: observe 409. Export evidence and open Engineering bug report. This is an expected fixture outcome, not a claim of a real bug.
3. **Throughput and delivery.** Reset, choose Rate limit & carrier filtering, and run its default five-attempt burst. Three messages are accepted and filtered; the last two attempts return 429. Inspect Retry-After. Advance +10s and retry the last request; it now accepts. Inspect Webhooks for applied, duplicate, stale and malformed fixtures. Select Delivered control, advance +10s if needed, and run a single request with its new key. Compare delivered versus filtered evidence and generate a Carrier escalation draft.

## Architecture

```text
Browser modules → same-origin local REST → session Simulator
    app.js          src/http.js            seeded IDs + logical clock
    api.js                                 token bucket + idempotency map
    workspace.js                           bounded request/message/event store
    details.js                             monotonic webhook reducer
```

`server.js` is the entry point. `src/http.js` serves a fixed asset allowlist and JSON endpoints. `src/simulator.js` contains the synchronous deterministic model; `src/store.js` defines retention. Browser coordination, transport, rendering and evidence inspection live in separate modules. The runtime is CommonJS; browser files use native ES modules.

| Endpoint | Operation |
| --- | --- |
| GET `/api/state` | Session metrics, scenarios and retained evidence |
| GET `/api/export` | Local evidence snapshot |
| POST `/api/submit` | Validated request or bounded burst (1–8) |
| POST `/api/rotate` | Replace current fixture credential |
| POST `/api/advance` | Advance logical time by integer seconds (1–3600) |
| POST `/api/reset` | Restore seed, clock and session stores |

All POST operations require an exact same-origin Origin header and JSON objects. Bodies over 8192 bytes are rejected. Unknown assets, paths and methods are rejected. CSP limits assets and connections to this origin, disables object embedding and framing, and prevents external form submissions. No backend code makes outbound requests.

## Design Decisions

- Acceptance and delivery are separate records. A 202 means acceptance; a carrier-filtered terminal state is not an API rejection.
- Idempotency checks follow authentication and precede rate limiting. Replays do not consume tokens or generate webhooks. Payload fingerprints include scenario, recipient and body. Credential rotation does not alter request identity.
- The bucket holds three tokens and refills one per ten logical seconds. Both transport failures consume an attempt token. Bursts suffix keys with the attempt number so they exercise throughput rather than replay.
- Keys expire at 300 logical seconds. The same intent can create a new message after expiry; inspect evidence before retrying an old key.
- Webhook fixtures run synchronously after acceptance: sent, terminal, duplicate terminal, stale sent, malformed. Only a newer valid revision can apply; terminal state never regresses. This demonstrates ordering without a background worker or actual callback traffic.
- Each cookie-scoped session retains at most 80 requests, 80 messages, 80 keys and 160 events. Eviction is oldest-first. A maximum of 32 sessions is retained, also oldest-first. Process restart loses all data. Aggregate metrics count all attempts in the session, while evidence and unresolved-case metrics reflect retained requests; exports may therefore contain only a recent window.
- Unresolved cases count scenarios whose latest retained API attempt failed; filtered delivery remains visible in delivery metrics and evidence. The UI explicitly labels this API recovery scope.
- Warm neutral surfaces, navy navigation, teal actions and compact monospace evidence keep the workspace readable. All assets and system fonts are local.

## Failure-mode table & actionable runbook

| Symptom | Evidence | Diagnosis | Recovery | Escalation criteria |
| --- | --- | --- | --- | --- |
| 401 | `AUTH_EXPIRED`, correlation ID, zero acceptance for attempt | Expired or superseded fixture | Rotate credential; retry unchanged intent | Still fails with current fixture |
| 429 | `RATE_LIMITED`, `Retry-After`, empty bucket | Throughput exhausted | Advance by retry interval; retry one request | Incorrect refill or missing retry header |
| Timeout, no message | `TIMEOUT_BEFORE_ACCEPTANCE`, no message ID | Pre-acceptance interruption | Same-key retry is safe; fixture intentionally repeats | Unexpected acceptance record |
| Timeout, message exists | `TIMEOUT_AFTER_ACCEPTANCE`, message ID | Ambiguous client result after acceptance | Same-key, same-payload replay | Replay creates a second acceptance |
| 409 | `IDEMPOTENCY_CONFLICT`, original key and changed body | Key reused for another intent | Restore payload or deliberately choose new key | Unchanged payload conflicts |
| Accepted but filtered | Message `filtered`, applied revision 2 | Synthetic carrier rejection | Compare delivered control; collect message IDs and revisions | Consistent filtering requiring carrier review |
| Duplicate / stale event | `applied: false`, revisions 2 / 1 | Expected reducer protection | Acknowledge; preserve terminal state | Terminal state regresses |
| Malformed webhook | Fixture HTTP 400, `applied: false` | Invalid event payload | Reject; preserve message state | Invalid fixture mutates state |
| Inline validation | Field-specific 422 response | Unsupported scenario or malformed input | Correct identified field; submit again | Valid fixture fails validation |

First identify the attempt and logical time. Inspect Response for status, structured error and headers. Check Message before any resend. Correlate Webhooks and retain applied/ignored revisions. Apply the matching recovery above, verify the resulting request and terminal delivery separately, then export the evidence bundle. Include expected versus actual behaviour, seed, scenario version and reproduction steps in an engineering handoff. Customer drafts use only observed synthetic evidence; carrier drafts need a filtered message and delivered control for comparison. Nothing is sent automatically.

For exact replay, reset to seed 179 and replay the exported retained requests, credential rotations and clock events in chronological order. If prior evidence was evicted, start a fresh short reproduction: a retained window alone cannot reconstruct evicted state. JSON exports include inputs, headers, responses, messages, events, findings and reproduction instructions. Only fixture credentials are allowed.

## Verification

`node:test` covers seeded replay, reset, auth recovery, rate-limit boundaries and Retry-After, both timeout boundaries, replay/conflict behaviour, key expiry, webhook ordering and malformed rejection, deterministic retention, input validation, isolated sessions, same-origin protection, oversized bodies and every static asset. HTTP tests close connections and servers.

Manual keyboard and responsive checklist:

- Tab from skip link through scenario selection, labelled composer, recovery controls and timeline. Verify visible focus and 44px primary controls.
- Submit invalid recipient/body/key/burst and verify associated inline errors and focus on the first invalid field.
- Verify loading disables duplicate submission and announces completion. Disconnect the server, submit, and confirm input remains intact and the retry instruction appears.
- At desktop widths inspect the three-column workspace; at 720–1099px verify two columns and full-width evidence. Below 720px inspect an event to open the evidence modal, cycle Tab/Shift+Tab, dismiss with Escape, and verify focus returns.
- Test at 200% zoom and 360px viewport: no page overflow; JSON and the event table scroll within their containers.
- Enable reduced motion. Confirm animation and transitions stop, with textual loading and status labels preserved.
- Cancel reset, then confirm reset; check metrics, clock and fixture defaults. Download JSON and verify it contains only synthetic evidence.

# Test integration

The SDK uses native `fetch` and accepts only fictional test-mode sessions. Run it on your server. Store API keys in environment variables; never include them in a customer bundle.

```js
import { createClearcaseClient } from './clearcase-client.mjs';
const clearcase = createClearcaseClient({
  apiKey: process.env.CLEARCASE_TEST_KEY, maxRetries: 2, timeoutMs: 10000,
});
const session = await clearcase.createSession(
  { region: 'SG', scenario: 'clean', identity_method: 'myinfo' },
  'your-stable-request-id-001',
);
// Hand session.hosted_url to the intended fictional applicant privately.
// The same key + same request returns the same session for 24 hours.
const current = await clearcase.getSession(session.id);
const page = await clearcase.getEvents({ limit: 50 });
// Continue with { after: page.next_cursor } while next_cursor is non-null.
```

After submission, `sendSignal({customerId,signal:'device_change',sourceEventId:'monitoring-event-001'})` reopens a fictional case for review. Repeated source IDs are deduplicated; mismatched data returns 409. Reuse a request's idempotency key after network errors. A 409 stale-workspace response should be retried after a short delay with the same key; use exponential backoff on 429/503. Do not retry non-idempotent operations blindly.

See `/openapi.json` on the live site for the contract. The authenticated admin integration playground calls the same endpoints. Customer links use URL fragments, scoped bearer tokens and a 72-hour expiry. Do not log the fragment or key.

`verify-receiver.mjs` demonstrates real HMAC-SHA256 / timestamp / event-ID handling. Clearcase currently delivers only to its internal mock receiver; this example does not connect an external endpoint. A real receiver needs a durable unique-event store, atomic processing, key rotation and endpoint verification.


## Reliability and hosted handoff (0.5)

The SDK retries network failures, 408/429/502/503/504 and explicit stale-workspace 409 responses. It reuses the same idempotency key or source event ID on every attempt. Payload conflicts and authentication failures are not retried. Backoff is exponential (250 ms base), honors `Retry-After` up to 60 seconds, and defaults to two retries. Each attempt times out after ten seconds. HTTP redirects are rejected and browser cookies are omitted. Use `AbortSignal` to cancel requests, waits, cursor iteration or polling.

```js
const controller = new AbortController();
const current = await clearcase.getSession(session.id, { signal: controller.signal });
for await (const event of clearcase.events({ limit: 50, maxPages: 100 })) {
  // Persist the event ID and process it exactly once in your own system.
}
// Optional bounded polling; a pending case may take human review and exceed this window.
const decided = await clearcase.waitForDecision(session.id, {
  signal: controller.signal, attempts: 12, intervalMs: 5000,
});
```

`ClearcaseError` has `status`, `retryable`, `attempts` and (for creation) `idempotencyKey`. An exhausted retry is not proof the server did not act. Reconcile or retry the same business key. There are no automatic retries for a new business operation under a different key.

For the customer UI, send only `hosted_url` from your authenticated server to the intended applicant. Do not send the API key. `hosted-handoff.mjs` validates the exact trusted origin, `/onboarding` path and expected fragment, then mounts a link with `noopener noreferrer`. Remove the link when the customer leaves the flow.

```js
import { mountHostedHandoff } from './hosted-handoff.mjs';
const cleanup = mountHostedHandoff(document.querySelector('#verification'), hosted_url);
// On route teardown: cleanup();
```

This is a browser hosted-link integration, not an iframe camera SDK or native mobile package. Do not log, analyze or place bearer links in third-party telemetry. The portal offers **Refresh status** and **Close session on this device**; closing removes this tab's saved credential, not the server record.

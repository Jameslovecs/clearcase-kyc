# Test integration

The SDK uses native `fetch` and accepts only fictional test-mode sessions. Run it on your server. Store API keys in environment variables; never include them in a customer bundle.

```js
import { createClearcaseClient } from './clearcase-client.mjs';
const clearcase = createClearcaseClient({ apiKey: process.env.CLEARCASE_TEST_KEY });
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
